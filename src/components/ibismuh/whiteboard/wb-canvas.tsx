"use client";

// S67 — the whiteboard playback canvas (E9 Phase A, E1 design §5).
// S68 — Phase B: the canvas becomes the EDIT surface.
//
// THE SEAM: this component plays a scene by calling the engine's PURE frame
// plan (timing.ts frameAt) and applying it with THE SAME page-side applier
// (wb-page.ts APPLY_FRAME_FN) inside a same-origin srcdoc iframe — the exact
// composition (composeScene) and the exact per-frame DOM contract the
// chromium renderer uses. Scrubbable playback is correct BY CONSTRUCTION:
// what the editor shows at t=12.4s is what the MP4 will contain at t=12.4s.
// There is no second animation implementation to drift.
//
// S68 viewport law: the iframe is laid out at the PROJECT's real pixel size
// (width × height — exactly the chromium viewport the renderer uses) and
// scaled to fit the dialog with a CSS transform. Phase A let the 1920px SVG
// clip inside a smaller viewport (a top-left crop, with the camera math
// assuming board.clientWidth = 1920); the transform keeps that client width
// pixel-identical to the render while showing the WHOLE board. Every
// coordinate the editing overlay computes goes through the same camera
// transform the applier applies (translate(tx,ty) scale(s), tx = W/2 − cx·s),
// so pointer hits land on the ink they appear to touch.
//
// Editing contract (Phase B scope): drag a placement to move it — the live
// drag patches the SAME transform attribute the applier writes, and the
// commit flows back to the studio (which owns the doc and PUTs it).
// Everything else (add/remove/scale/rotate/z-order, events, camera keys)
// is the studio's form work — the canvas stays the frame-plan mirror.
//
// W9 — THE CLOCK LAW: playback is WALL-CLOCK paced (preview-clock.ts), not
// one-frame-per-rAF-tick. Scene time maps absolutely to the wall clock and
// is quantized to the export's frame boundaries, so the preview runs at 1×
// real time at ANY refresh rate (60/120/144 Hz), survives dropped frames,
// and does not leap across hidden tabs — while painting exactly the frame
// states the MP4 will contain. The deterministic export clock is untouched.
import { useCallback, useEffect, useRef, useState } from "react";

import { ACCENT_CARRIER_IDS, handAssetIdFor, handTrembleScaleFor, poseHandAssetIdFor, loadLibrary, type AssetRole, type WhiteboardAsset } from "@/lib/ibismuh/whiteboard/assets";
import { handPoseSvgFor } from "@/lib/ibismuh/whiteboard/sleeved-hand";
// WB-03B-S — the registered-ink guide metadata enrichment (the capacity
// scheduler's semantic vocabulary — the SAME rows the render builds; the
// parity law).
import { guideMetaFromAsset } from "@/lib/ibismuh/whiteboard/registered-ink";
import { composeScene, framePayload, APPLY_FRAME_FN } from "@/lib/ibismuh/whiteboard/wb-page";
import {
  buildGeometry,
  cameraAt,
  estimateSceneInkWindowMs,
  frameAt,
  resolveCarriedInk,
  sceneDurationMs,
  tracedSplitForScene,
  type WordAnchors,
} from "@/lib/ibismuh/whiteboard/timing";
// W2 — the semantic beat compiler: the preview schedules through the same
// beatSceneEvents the renderer runs (the one-source law — preview ≡ final).
import { beatSceneEvents } from "@/lib/ibismuh/whiteboard/beat-plan";
// WB-01 — the preview resolves the production configuration through the
// SAME canonical resolver the render admission runs (one contract, both
// surfaces) and passes the resolved laws to the camera seam (the Phase 0
// fix). The beat compiler keeps the project's own stamp resolution
// (resolveQualityLaws — byte-identical to the pre-WB-01 call; the equality
// with the admission's set is pinned by the WB-01 battery).
import { resolveQualityLaws } from "@/lib/ibismuh/whiteboard/quality-profile";
import { resolveWhiteboardProductionConfig } from "@/lib/ibismuh/whiteboard/production-config";
// P2B — the narration-aware choreography integration: the preview runs the
// ONE shared preparation seam the render path runs (same IR, same plan, same
// receipts — preview ≡ final by construction). The prepared geometry binds
// the scene's geometry name below; the beat compiler stays the only
// scheduling entry (the timing kernel keeps every WHEN law).
import {
  prepareChoreographyGeometry,
  type ChoreographyScenePrepReport,
} from "@/lib/ibismuh/whiteboard/stroke-choreography";
// WB-P5 Phase 4 — the runtime report type the studio's draw timeline rides
// (the ONE effective schedule, reported upward — no shadow schedule).
import type { ClockReport } from "@/lib/ibismuh/whiteboard/draw-timeline-model";
import { scenePauseMs } from "@/lib/ibismuh/whiteboard/timing";
// G2 — the camera seam the render runs (preview ≡ final): cameraless
// scenes adopt the content-directed keys here exactly like render.ts.
import { carryRectFor, effectiveCameraKeys } from "@/lib/ibismuh/whiteboard/camera-director";
// W9 — the wall-clock-paced preview clock (the 60/120/144 Hz law): scene
// time advances with the wall clock, quantized to the SAME frame boundaries
// the export samples — never one frame per rAF tick.
import { PreviewClock } from "@/lib/ibismuh/whiteboard/preview-clock";
import type { Placement } from "@/lib/ibismuh/whiteboard/svg";
import { placementKey, type AnimationEvent, type WhiteboardProject } from "@/lib/ibismuh/whiteboard/storyboard";

export interface WbEditing {
  /** The SELECTED placement's identity key (Phase B — the legacy key IS
   *  the assetId; two placements of one asset select separately). */
  selectedAssetId: string | null;
  /** Live-drag reporter (the studio mirrors it into its edit buffer).
   *  Addresses the placement by its identity key. */
  onPlacementDrag: (placementKey: string, placement: Placement) => void;
  /** Commit on pointer-up (the studio writes it into the project). */
  onPlacementCommit: (placementKey: string, placement: Placement) => void;
  onSelect: (placementKey: string | null) => void;
}

export interface WbCanvasProps {
  project: WhiteboardProject;
  sceneIndex: number;
  playing: boolean;
  /** Imperative scrub: a fresh nonce applies the tMs immediately. */
  seek: { tMs: number; nonce: number } | null;
  /** Throttled (~10 Hz) time reporter for the studio's slider. */
  onTime: (tMs: number) => void;
  onEnded: () => void;
  /** WB-P5 Phase 4 — the runtime REPORT: whenever the schedule for the
   *  current scene is (re)built, the canvas hands the studio the SAME
   *  effective events it applies and the SAME clock it runs — the draw
   *  timeline's bars and the transport's scale ride ONE derivation (no
   *  shadow schedule, no second clock). Reported during the setup effect
   *  (never during render); the studio stores it verbatim. */
  onRuntime?: (info: WbRuntimeInfo) => void;
  /** S68 — measured narration durations (scene id → ms) from the GET route;
   *  present ⇒ the canvas times the scene exactly like the render will. */
  voMs?: Record<string, number>;
  /** Slice 4 — the per-scene WORD ANCHORS from the anchors endpoint (the
   *  SAME ladder the render runs, anchors-service.ts): present ⇒ the beat
   *  plan schedules each scene inside its SPOKEN window exactly like the
   *  delivered MP4 does. Absent (no VO / fetch failed) ⇒ the estimator —
   *  the identical degradation the render applies. */
  anchorsBySceneId?: Record<string, WordAnchors>;
  /** S68 Phase B — editing state (absent ⇒ pure playback, pointer-blind). */
  editing?: WbEditing;
  /** S69 Phase C — the video's UPLOADED assets (the GET route's wire
   *  payload): merged into the runtime library through the same
   *  loadLibrary(uploads) the server validates against — the canvas and
   *  the renderer agree on the asset universe by construction. */
  uploadedAssets?: WhiteboardAsset[];
}

/** WB-P5 Phase 4 — what the canvas reports upward after each schedule
 *  build: the scene the report belongs to, the clock derivation (the A4
 *  report: effective duration + the fill law's ink floor + the source the
 *  clock came from), and the EFFECTIVE events (authored verbatim + the
 *  fill law's derived work) the preview applies frame-for-frame. */
export interface WbRuntimeInfo extends ClockReport {
  sceneId: string;
  events: AnimationEvent[];
}

/** The per-scene draw schedule + geometry — built once per scene change.
 *  P2B: EXPORTED for the preview/export parity battery (the one-source law
 *  under test — the battery drives the REAL runtime against a documented
 *  replica of the render-side argument build). */
export function sceneRuntime(
  project: WhiteboardProject,
  sceneIndex: number,
  voMs: Record<string, number> | undefined,
  uploadedAssets: WhiteboardAsset[] | undefined,
  anchorsBySceneId: Record<string, WordAnchors> | undefined
) {
  const lib = loadLibrary(uploadedAssets ?? []);
  // WB-01 — the preview resolves the production configuration through the
  // SAME canonical resolver the render admission runs (one contract, both
  // surfaces — spec §7.8). The admission would refuse an invalid
  // professional config at render time; the preview resolves leniently
  // (the editor must stay open on a broken doc so the user can fix it —
  // the diagnostics ride the runtime info instead of a refusal).
  const productionConfig = resolveWhiteboardProductionConfig(project);
  const productionLaws = productionConfig.effectiveQualityLaws;
  const builtGeometry = buildGeometry(
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths, guides: guideMetaFromAsset(ex.asset) }))
  );
  const scene = project.scenes[sceneIndex];
  // P2B — THE PREPARATION SEAM: when the scene opts in, the Compiled Stroke
  // IR's planned order is applied through the SAME shared function the
  // render loop runs, and the prepared map BINDS the scene's `geometry`
  // name — every consumer below (the ink floor, the beat compiler, the
  // traced split, the carry, the camera) reads the one prepared map. The
  // flag gate lives HERE, at the call site (the seam itself is pure — the
  // parity battery drives it directly); absent/false = byte-identical
  // legacy behavior (the additive law, the production default OFF).
  const prep =
    scene.strokeChoreography === true
      ? prepareChoreographyGeometry({ scene, geometry: builtGeometry, extractedByAsset: lib.extracted, assetsByAsset: lib.assets })
      : null;
  const geometry = prep ? prep.geometry : builtGeometry;
  // S68 — the editor rides the MEASURED VO when one exists (the GET route's
  // voMs), else the narration estimate: the same precedence
  // (explicit > VO-measured > estimate) the render's sceneDurationMs applies.
  // WB-P5 Phase 5 (A4) — the INK FLOOR joins the preview's clock derivation
  // exactly as the render's estimateProjectFrames passes it: a DERIVED clock
  // rises to the scheduler's own minimal completing window (the beat-overflow
  // law), an AUTHORED clock stays senior. Before this fix the preview could
  // run a shorter clock than the MP4 for ink-heavy scenes — preview ≡ final
  // is the law, on both sides of the seam.
  const inkFloorMs = estimateSceneInkWindowMs(scene, geometry);
  const voSceneMs = voMs?.[scene.id] ?? null;
  const durationMs = sceneDurationMs(scene, voSceneMs, inkFloorMs);
  // A-contract — the preview rides the ABSOLUTE span (base clock + the
  // authored pause-before-next) exactly like the render's clock: the pause
  // is real preview frames (the parked hand on the finished board). The
  // scheduler below keeps the BASE clock — one law, two surfaces.
  const totalDurationMs = durationMs + scenePauseMs(scene);
  const clockSource: ClockReport["source"] =
    scene.durationMs && scene.durationMs > 0 ? "authored" : voSceneMs && voSceneMs > 0 ? "vo" : "estimate";
  // W2 — the matcher's vocabulary (the same build the renderer makes): the
  // beat plan is a pure function of (scene, duration, geometry, tags), so
  // the preview and the final render agree frame-for-frame.
  const assetTags = new Map<string, string[]>(
    [...lib.assets.values()].map((a) => [a.id, a.tags])
  );
  // S147 — the matcher's extended vocabulary (the same build the renderer
  // makes): alts + role, so the preview's beat plan matches the final's.
  // D4 — durWeight joins the SAME map (the preview's schedules ride the
  // authored speed weights exactly like the final render — one source).
  // WB-P2-E — accent joins too (the punchline law rides the preview exactly
  // like the final — one law, two surfaces).
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
    [...lib.assets.values()].map((a) => [
      a.id,
      { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) },
    ])
  );
  // W7 — the pose selector's vocabulary (the same build the renderer makes).
  const roles = new Map<string, AssetRole>();
  for (const a of lib.assets.values()) {
    if (a.role) roles.set(a.id, a.role);
  }
  // W6 — the carry plan resolved EXACTLY like the render seam does: the
  // previous scene's ink at its own clock (VO-measured when the editor
  // knows it), through the same resolveCarriedInk — one source, no drift
  // between what the preview shows and what the MP4 contains.
  const prevScene = sceneIndex > 0 ? project.scenes[sceneIndex - 1] : null;
  const carry =
    prevScene && scene.board?.mode === "continuous"
      ? resolveCarriedInk(
          prevScene,
          sceneDurationMs(prevScene, voMs?.[prevScene.id] ?? null),
          scene.board
        )
      : null;
  // P0 — the traced-remainder fade keys: the SAME tracedSplitForScene
  // derivation the scheduler used (one source, both surfaces) — the setup
  // pre-hides these paths with the marker the applier's fade reads.
  // Slice 4 — the anchors ride along: the fade windows are computed on the
  // SPOKEN split exactly like the render's (the same anchors the ladder
  // produced, or the same absence).
  const anchorsForScene = anchorsBySceneId?.[scene.id];
  const tracedSplit = tracedSplitForScene(scene, geometry, assetTags, durationMs, anchorsForScene);
  // G2 — the scene's EFFECTIVE camera, resolved through the SAME seam the
  // render path uses (author keys senior; cameraless multi-beat scenes
  // adopt the content-directed keys) so the preview's framing is the
  // final's framing, frame for frame. G14 — the carry rect rides the same
  // one-source helper the render seam uses: a continuous scene OPENS on
  // its accumulated board in the preview exactly as it does in the MP4.
  // Slice 4 — the events schedule INSIDE the spoken window when the scene's
  // anchors exist (the same anchors the render passes — the one-source
  // law, preview ≡ final); absent anchors keep the estimator schedule.
  // WB-01 — the beat compiler's laws ride the project's OWN stamp resolution
  // (resolveQualityLaws — byte-identical to the pre-WB-01 call); the
  // ADMISSION-resolution equality is pinned by the WB-01 battery (D2), and
  // the camera seam below passes the admission-resolved laws (one
  // arithmetic, both surfaces — preview ≡ final).
  const events = beatSceneEvents(scene, durationMs, geometry, assetTags, anchorsForScene, assetMeta, resolveQualityLaws(project.qualityProfile), { fps: project.fps });
  const carryRect = carryRectFor(scene, prevScene, geometry);
  // WB-01 — the resolved laws ride the camera seam NOW, exactly like the
  // render path (the Phase 0 audit's configured-but-never-executed
  // finding): the premium camera laws act in the preview the same frame
  // they act in the MP4 — one seam, both surfaces (the parity law).
  const cameraKeys = effectiveCameraKeys(scene, project.width, project.height, durationMs, geometry, events, { assetTags, carryRect, laws: productionLaws });
  return {
    lib,
    geometry,
    scene,
    durationMs,
    totalDurationMs,
    inkFloorMs,
    clockSource,
    events,
    cameraKeys,
    carry,
    roles,
    fadeKeys: new Set(tracedSplit?.remainder ?? []),
    // P2B — the choreography receipt (the parity law): the SAME report the
    // render result carries for the scene (byte-identical JSON), null when
    // the scene did not opt in.
    choreography: (prep?.report ?? null) as ChoreographyScenePrepReport | null,
  };
}

/** Placement bbox corners in SCENE space: R(rot)·s·(u,v) + (x,y) over the
 *  asset's viewBox corners. The overlay outline and the hit-test share it. */
function placementCorners(
  assetW: number,
  assetH: number,
  pl: Placement
): { x: number; y: number }[] {
  const r = (pl.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return (
    [
      { u: 0, v: 0 },
      { u: assetW, v: 0 },
      { u: assetW, v: assetH },
      { u: 0, v: assetH },
    ] as const
  ).map(({ u, v }) => ({
    x: pl.x + (u * cos - v * sin) * pl.scale,
    y: pl.y + (u * sin + v * cos) * pl.scale,
  }));
}

/** Ray-cast point-in-polygon (scene space). */
function pointInPoly(p: { x: number; y: number }, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export default function WbCanvas({
  project,
  sceneIndex,
  playing,
  seek,
  onTime,
  onEnded,
  onRuntime,
  voMs,
  anchorsBySceneId,
  editing,
  uploadedAssets,
}: WbCanvasProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const runtimeRef = useRef<ReturnType<typeof sceneRuntime> | null>(null);
  const tRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  // W9 — the wall-clock-paced preview clock (one per fps; recreated only
  // when the project's fps changes — declared BEFORE the loop effect so the
  // loop always finds it). The mirror tRef stays for the overlay math.
  const clockRef = useRef<PreviewClock | null>(null);
  useEffect(() => {
    clockRef.current = new PreviewClock({ fps: project.fps });
    tRef.current = 0;
  }, [project.fps]);
  const lastReportRef = useRef(0);
  const setupRef = useRef<(() => void) | null>(null);
  const applyFrameRef = useRef<((tMs: number) => void) | null>(null);
  const cbRef = useRef({ onTime, onEnded });
  // WB-P5 Phase 4 — the runtime reporter rides the latest-callback ref too
  // (assigned in an effect; the setup effect reads it at build time).
  const onRuntimeRef = useRef(onRuntime);
  const lastDragRef = useRef(new Map<string, Placement>());

  // The fit scale: state drives the render (transform + overlay viewBox);
  // the ref mirrors it for EVENT-TIME math (the pointer handlers must never
  // read a stale closure — they read the ref).
  const [scaleK, setScaleK] = useState(1);
  const scaleKRef = useRef(1);

  useEffect(() => {
    // The latest-callback ref — assigned in an effect, never during render
    // (React's ref rules; the loop reads it at frame time).
    cbRef.current = { onTime, onEnded };
    onRuntimeRef.current = onRuntime;
  }, [onTime, onEnded, onRuntime]);

  // The fit-to-dialog scale: container width / project width. The iframe
  // itself stays at the project's real pixel size (the renderer's layout).
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const k = wrap.clientWidth / project.width;
      const clamped = Number.isFinite(k) && k > 0 ? k : 1;
      scaleKRef.current = clamped;
      setScaleK(clamped);
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [project.width]);

  // Rebuild the page when the scene changes; reset the clock. S68: an EDIT
  // commit changes `project` without changing the scene — rebuild the page
  // (fresh compose + schedule from the new doc) but KEEP the scrub position.
  const prevSceneRef = useRef(-1);
  // P5 — THE GENERATION TOKEN: every srcdoc swap gets a monotonically
  // increasing generation; the iframe carries it (dataset.gen = the intent),
  // and the document carries it (window.__wbGen = set by the setup script
  // AFTER the maps + hidden state are registered). A load handler or frame
  // callback whose generation does not match the CURRENT effect's generation
  // is STALE and no-ops — the three races this kills:
  //   (a) a stale document's load firing after a newer swap replaced the
  //       intent (the old code ran the newest setup against whatever DOM
  //       happened to be live);
  //   (b) the rAF loop's applyFrame hitting the OLD window (old maps, stale
  //       ink) with the NEW runtime's payload — the "stale DOM after document
  //       replacement" defect;
  //   (c) any frame callback against a NEW document whose setup has not yet
  //       registered the maps (the pre-setup paint is managed-hidden by the
  //       compose, but a premature apply could still write partial state —
  //       now impossible).
  const genRef = useRef(0);
  useEffect(() => {
    const gen = ++genRef.current;
    const sceneChanged = prevSceneRef.current !== sceneIndex;
    prevSceneRef.current = sceneIndex;
    if (sceneChanged) {
      tRef.current = 0;
      // W9 — the new scene starts the clock from zero, live even when the
      // loop keeps running across the change (no re-anchor dependency on
      // the transport state).
      clockRef.current?.reset();
    }
    runtimeRef.current = null; // rebuilt lazily below, after setContent
    const iframe = iframeRef.current;
    if (!iframe) return;
    // The INTENT rides the iframe: any callback that reads a different
    // generation than the iframe's current dataset is stale by definition.
    iframe.dataset.gen = String(gen);
    const rt = (runtimeRef.current ??= sceneRuntime(project, sceneIndex, voMs, uploadedAssets, anchorsBySceneId));
    // WB-P5 Phase 4 — the runtime REPORT (after the build, before the page
    // setup): the studio's draw timeline and transport read the SAME
    // schedule this preview applies. Fires on every rebuild (scene change,
    // edit commit, anchors arrival) — the deps of this effect are exactly
    // the schedule's inputs, so the report can never go stale.
    onRuntimeRef.current?.({
      sceneId: rt.scene.id,
      durationMs: rt.durationMs,
      inkFloorMs: rt.inkFloorMs,
      source: rt.clockSource,
      events: rt.events,
      pauseMs: rt.totalDurationMs - rt.durationMs,
    });
    const composed = composeScene(rt.scene, project, rt.lib.assets, rt.carry);
    const setup = () => {
      // P5 — STALE-LOAD GUARD: a load event from a generation other than
      // the CURRENT intent no-ops (the old code ran the newest closure
      // against whatever document was live — the stale-generation race).
      if (iframe.dataset.gen !== String(gen)) return;
      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc || !win) return;
      // The same three setup passes render.ts runs inside chromium:
      // (1) defs root + the hand pose groups + scale, (2) the plan-key →
      // element-id maps, (3) per-path dasharrays from OUR geometry.
      const board = doc.getElementById("board");
      const hand = doc.getElementById("hand");
      if (!board || !hand) return;
      const defs = doc.createElementNS("http://www.w3.org/2000/svg", "defs");
      defs.id = "defs-root";
      board.appendChild(defs);
      // W7 — the pose groups (the project's style + side picks the tool).
      // W8 — the duster rides alongside (the carried-ink erase window).
      // G3 — the pose assets resolve PER STYLE (the photo family's traced
      // point/rest/erase hands); the renderer's setup rides the same law.
      const toolHand = rt.lib.assets.get(handAssetIdFor(project.hand.style, project.hand.side));
      const pointHand = rt.lib.assets.get(poseHandAssetIdFor("point", project.hand.style, project.hand.side));
      const restHand = rt.lib.assets.get(poseHandAssetIdFor("rest", project.hand.style, project.hand.side));
      const eraserHand = rt.lib.assets.get(poseHandAssetIdFor("erase", project.hand.style, project.hand.side));
      // WB-03B-R WP1 — the pose-art swap rides THE ONE selector (the same
      // function the renderer's setup pass stamps — preview ≡ export).
      const hands: Record<string, string> = {
        write: toolHand ? handPoseSvgFor(toolHand, toolHand.svg) : "",
        draw: toolHand ? handPoseSvgFor(toolHand, toolHand.svg) : "",
        point: pointHand ? handPoseSvgFor(toolHand ?? pointHand, pointHand.svg) : "",
        circle: pointHand ? handPoseSvgFor(toolHand ?? pointHand, pointHand.svg) : "",
        rest: restHand ? handPoseSvgFor(toolHand ?? restHand, restHand.svg) : "",
        erase: eraserHand ? handPoseSvgFor(toolHand ?? eraserHand, eraserHand.svg) : "",
      };
      for (const [pose, svg] of Object.entries(hands)) {
        const el = hand.querySelector(`[data-pose="${pose}"]`);
        if (el) el.innerHTML = svg;
      }
      if (project.hand.style === "none") hand.setAttribute("data-hand", "none");
      else hand.removeAttribute("data-hand");
      hand.setAttribute("data-scale", String(project.hand.scale));
      hand.setAttribute("data-sleeved", String(!!hand.querySelector("[data-sleeve]")));
      // G3 — the rotation-wobble scale, the SAME law the renderer's setup
      // stamps (one formula, both riders — editor ≡ final).
      hand.setAttribute("data-tremble", String(handTrembleScaleFor(project.hand.style)));
      const w = win as unknown as {
        __wbDraw?: Map<string, string>;
        __wbText?: Map<string, string>;
        __wbApply?: (payloadJson: string) => boolean;
      };
      w.__wbDraw = new Map(composed.pathEls);
      w.__wbText = new Map(composed.textEls);
      for (const [key, elId] of composed.pathEls) {
        // Phase B — the key's first segment is the PLACEMENT identity; the
        // compose pass registered key → assetId for the geometry lookup.
        const pathId = key.slice(key.indexOf("::") + 2);
        const assetId = composed.pathAssetIds.get(key) ?? "";
        // P0 — the traced remainder: opacity-fade ONLY (no dash machinery —
        // the colors applier drives these elements at the completion
        // boundary). Same derivation the scheduler used (one source).
        if (rt.fadeKeys.has(key)) {
          const el = doc.getElementById(elId);
          if (el) {
            (el as unknown as { style: CSSStyleDeclaration }).style.opacity = "0";
            el.dataset.fade = "1";
          }
          continue;
        }
        const segs = rt.geometry.get(assetId)?.paths.get(pathId);
        if (!segs) continue;
        let len = 0;
        for (const g of segs) len += g.lengths[g.lengths.length - 1] ?? 0;
        const el = doc.getElementById(elId);
        if (!el) continue;
        el.dataset.len = String(len);
        el.setAttribute("stroke-dasharray", `${len} ${len}`);
        el.setAttribute("stroke-dashoffset", String(len));
        (el as unknown as { style: CSSStyleDeclaration }).style.opacity = "0";
      }
      for (const [, elId] of composed.textEls) {
        const el = doc.getElementById(elId);
        if (el) (el as unknown as { style: CSSStyleDeclaration }).style.opacity = "0";
      }
      // The applier itself, injected once — the page then drives it exactly
      // like the renderer's page.evaluate does. The generation stamp lands
      // LAST: window.__wbGen === gen means the maps, the hidden state and
      // the applier are ALL registered — frame callbacks may proceed.
      const script = doc.createElement("script");
      script.textContent = `window.__wbApply = (${APPLY_FRAME_FN}); window.__wbGen = ${gen};`;
      doc.body.appendChild(script);
      // First frame paints immediately (at the preserved scrub position).
      applyFrame(tRef.current);
    };

    const applyFrame = (tMs: number) => {
      // P5 — STALE-FRAME GUARD: the frame must match BOTH the iframe's
      // intent generation AND the live document's registered generation.
      // A frame aimed at a swapped-out document, or at a document whose
      // setup has not completed, no-ops — it can never write partial or
      // cross-generation state.
      if (iframe.dataset.gen !== String(gen)) return;
      const rt2 = runtimeRef.current;
      const win = iframe.contentWindow;
      if (!rt2 || !win) return;
      if ((win as unknown as { __wbGen?: number }).__wbGen !== gen) return;
      const frame = frameAt(project, rt2.scene, rt2.events, rt2.geometry, tMs, rt2.carry, rt2.roles, rt2.cameraKeys);
      const payload = framePayload(frame, project.width, project.height);
      (win as unknown as { __wbApply?: (p: string) => boolean }).__wbApply?.(payload);
    };
    // expose for the loop below
    applyFrameRef.current = applyFrame;
    setupRef.current = setup;

    iframe.srcdoc = composed.html;
  }, [project, sceneIndex, voMs, uploadedAssets, anchorsBySceneId]);

  // The iframe fires onLoad for every srcdoc swap.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const onLoad = () => setupRef.current?.();
    iframe.addEventListener("load", onLoad);
    return () => iframe.removeEventListener("load", onLoad);
  }, []);

  // The playback loop: rAF drives the WALL CLOCK; the plan applies per
  // frame. W9 — scene time maps absolutely to the wall clock (anchor +
  // elapsed) and is quantized to the export's frame boundaries: pacing is
  // 1× real time at ANY refresh rate, gaps beyond the stall threshold
  // (hidden tab) do not count, and the end-of-playback hold matches the
  // legacy semantics. Re-play after the end restarts from zero.
  useEffect(() => {
    const clock = clockRef.current;
    if (!playing) {
      clock?.pause();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }
    if (!clock) return;
    clock.start();
    const step = (now: number) => {
      const rt = runtimeRef.current;
      if (!rt) return;
      const res = clock.tick(now, rt.totalDurationMs);
      tRef.current = res.tMs;
      if (res.advanced) {
        applyFrameRef.current?.(res.tMs);
      }
      if (now - lastReportRef.current > 100) {
        lastReportRef.current = now;
        cbRef.current.onTime(res.tMs);
      }
      if (res.ended) {
        cbRef.current.onEnded();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      clock.pause();
    };
  }, [playing, project.fps]);

  // Imperative scrub. W9 — the seek clamps and RE-ANCHORS the clock, so a
  // seek while playing continues playback from the new position at 1× wall
  // rate (the studio pauses before scrubbing, but the clock is correct
  // either way).
  useEffect(() => {
    if (!seek) return;
    const rt = runtimeRef.current;
    const clock = clockRef.current;
    if (!rt || !clock) return;
    const t = clock.seek(seek.tMs, rt.totalDurationMs);
    tRef.current = t;
    applyFrameRef.current?.(t);
    cbRef.current.onTime(t);
  }, [seek]);

  // ---- S68 Phase B — the editing overlay --------------------------------
  // Scene-space ↔ wrapper-pixel through the SAME transform the applier
  // applies to the camera group: q = s·p + (W/2 − s·cx, H/2 − s·cy), then
  // the CSS scale k. cameraAt includes the deterministic drift, so the
  // overlay tracks the ink exactly at the scrub position. The geom closure
  // is refreshed into a ref every render; pointer handlers read the ref
  // (never a stale render's closure).
  type Geom = {
    rt: ReturnType<typeof sceneRuntime>;
    s: number;
    toPx: (p: { x: number; y: number }) => { x: number; y: number };
    fromPx: (px: number, py: number) => { x: number; y: number };
  };
  const geomRef = useRef<(() => Geom | null) | null>(null);
  const computeGeom = useCallback((): Geom | null => {
    const rt = runtimeRef.current;
    const k = scaleKRef.current;
    if (!rt || !k) return null;
    const cam = cameraAt(rt.scene, project.width, project.height, tRef.current);
    const s = cam.scale;
    const tx = project.width / 2 - cam.cx * s;
    const ty = project.height / 2 - cam.cy * s;
    const toPx = (p: { x: number; y: number }) => ({
      x: (p.x * s + tx) * k,
      y: (p.y * s + ty) * k,
    });
    const fromPx = (px: number, py: number) => ({
      x: (px / k - tx) / s,
      y: (py / k - ty) / s,
    });
    return { rt, s, toPx, fromPx };
  }, [project.width, project.height]);
  // The pointer handlers + overlay read THIS ref — refreshed after every
  // render so event-time math never sees a stale closure.
  useEffect(() => {
    geomRef.current = computeGeom;
  }, [computeGeom]);

  const drawOverlay = useCallback(() => {
    const svg = overlayRef.current;
    const geom = geomRef.current?.() ?? null;
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!editing || !geom) return;
    for (const pl of geom.rt.scene.placements) {
      const asset = geom.rt.lib.assets.get(pl.assetId);
      if (!asset) continue;
      const selKey = placementKey(pl);
      // The live drag wins over the committed doc — the outline tracks the
      // pointer, not the last save.
      const live = lastDragRef.current.get(selKey);
      const shown = live ?? pl.placement;
      const selected = selKey === editing.selectedAssetId;
      const pts = placementCorners(asset.viewBox.w, asset.viewBox.h, shown)
        .map(geom.toPx)
        .map((p) => `${p.x},${p.y}`)
        .join(" ");
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      poly.setAttribute("points", pts);
      poly.setAttribute("fill", "none");
      poly.setAttribute("stroke", selected ? "#22d3ee" : "rgba(255,255,255,0.28)");
      poly.setAttribute("stroke-width", selected ? "2.5" : "1.5");
      poly.setAttribute("stroke-dasharray", selected ? "" : "6 4");
      svg.appendChild(poly);
    }
  }, [editing]);
  useEffect(() => {
    drawOverlay();
  }, [drawOverlay, project, sceneIndex, seek, scaleK, voMs]);

  // Pointer interactions (edit mode only): hit-test topmost, drag moves.
  useEffect(() => {
    const svg = overlayRef.current;
    if (!svg || !editing) return;
    let drag: { key: string; grabDX: number; grabDY: number; orig: Placement } | null = null;

    const localPoint = (e: PointerEvent) => {
      const rect = svg.getBoundingClientRect();
      return { px: e.clientX - rect.left, py: e.clientY - rect.top };
    };
    const hitTest = (px: number, py: number) => {
      const geom = geomRef.current?.() ?? null;
      if (!geom) return null;
      const p = geom.fromPx(px, py);
      // Topmost = LAST in the array (composeScene draws in array order).
      for (let i = geom.rt.scene.placements.length - 1; i >= 0; i--) {
        const pl = geom.rt.scene.placements[i];
        const asset = geom.rt.lib.assets.get(pl.assetId);
        if (!asset) continue;
        if (pointInPoly(p, placementCorners(asset.viewBox.w, asset.viewBox.h, pl.placement)))
          return pl;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const { px, py } = localPoint(e);
      const hit = hitTest(px, py);
      const geom = geomRef.current?.() ?? null;
      if (!hit || !geom) {
        editing.onSelect(null);
        return;
      }
      editing.onSelect(placementKey(hit));
      const p = geom.fromPx(px, py);
      drag = {
        key: placementKey(hit),
        grabDX: p.x - hit.placement.x,
        grabDY: p.y - hit.placement.y,
        orig: { ...hit.placement },
      };
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag) return;
      const geom = geomRef.current?.() ?? null;
      const iframe = iframeRef.current;
      if (!geom || !iframe) return;
      const { px, py } = localPoint(e);
      const p = geom.fromPx(px, py);
      const next: Placement = {
        x: Math.round(p.x - drag.grabDX),
        y: Math.round(p.y - drag.grabDY),
        scale: drag.orig.scale,
        rotateDeg: drag.orig.rotateDeg,
      };
      // Live patch — the SAME attribute write the applier performs for
      // placements (wb-page APPLY_FRAME_FN's placements loop). Phase B —
      // groups are g-<placementKey>.
      const g = iframe.contentDocument?.getElementById(`g-${drag.key}`);
      if (g)
        g.setAttribute(
          "transform",
          `translate(${next.x} ${next.y}) rotate(${next.rotateDeg}) scale(${next.scale})`
        );
      lastDragRef.current.set(drag.key, next);
      editing.onPlacementDrag(drag.key, next);
      drawOverlay();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!drag) return;
      try {
        svg.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      const last = lastDragRef.current.get(drag.key);
      if (last) editing.onPlacementCommit(drag.key, last);
      lastDragRef.current.delete(drag.key);
      drag = null;
    };
    svg.addEventListener("pointerdown", onPointerDown);
    svg.addEventListener("pointermove", onPointerMove);
    svg.addEventListener("pointerup", onPointerUp);
    svg.addEventListener("pointercancel", onPointerUp);
    return () => {
      svg.removeEventListener("pointerdown", onPointerDown);
      svg.removeEventListener("pointermove", onPointerMove);
      svg.removeEventListener("pointerup", onPointerUp);
      svg.removeEventListener("pointercancel", onPointerUp);
    };
    // The handlers read editing + drawOverlay through the closure — rebind
    // per identity change (the studio passes memoized objects/callbacks).
  }, [editing, drawOverlay]);

  return (
    <div
      ref={wrapRef}
      className="relative w-full overflow-hidden rounded-xl border border-white/10 bg-black/40"
      style={{ aspectRatio: `${project.width} / ${project.height}` }}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: project.width,
          height: project.height,
          transform: `scale(${scaleK})`,
        }}
      >
        <iframe
          ref={iframeRef}
          title="Whiteboard preview"
          sandbox="allow-same-origin allow-scripts"
          className="border-0"
          style={{
            width: project.width,
            height: project.height,
            // P6 Phase 2A — the first-paint transition: during an srcdoc
            // navigation the browser paints the iframe's OWN background
            // (white by default) until the new document commits. Giving the
            // element the CURRENT scene's board color turns the swap flash
            // into the paper color — the navigation window now reads as the
            // board, and the post-load state is still the managed-hidden
            // compose (clean board until setup registers, the P5 law).
            background: project.scenes[sceneIndex]?.background ?? "#ffffff",
          }}
        />
      </div>
      {editing && (
        <svg
          ref={overlayRef}
          className="absolute inset-0 h-full w-full cursor-move touch-none"
          viewBox={`0 0 ${project.width * scaleK} ${project.height * scaleK}`}
        />
      )}
    </div>
  );
}
