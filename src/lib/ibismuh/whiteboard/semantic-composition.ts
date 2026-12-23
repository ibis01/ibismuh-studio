// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the Composition Director).
//
// WHAT THIS IS: the mandate's Phase D, realized for the semantic plan: each
// act's REPRESENTATION selects a deterministic layout family; entities sit
// in safe-margin slots sized by their role (hero vs satellite); flow
// arrows attach at SEMANTIC ANCHORS (never arbitrary coordinates); every
// act gets an establishing camera key plus purposeful focus keys (the
// camera-director's own framing formula — `framingFor` — reused, never a
// second zoom law); the act's focal rects ride out to the quality gate.
//
// LAWS (pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · DETERMINISTIC — same plan + graph + library → same placements,
//     byte-for-byte. No randomness, no clock.
//   · SAFE MARGINS — essential content stays inside the 5% safe frame;
//     the gate refuses clipped entities (the computed rects ARE the
//     evidence).
//   · CONTINUITY — a carried entity keeps its previous act's rect (it is
//     NOT re-placed — the carried-and-re-placed law); new slots resolve
//     collisions against the carried rects by bounded, deterministic
//     shifting.
//   · CAMERA PURPOSE — an establishing key per act, then a focus key only
//     when the focal group meaningfully changes (Δ center or Δ zoom past
//     the thresholds); the count is bounded. No movement for an activity
//     metric's sake.
//   · ANCHOR TRUTH — a connection arrow attaches at the relationship's
//     declared anchor fractions (roots/leaves/stem), translated through
//     the entity's placed rect.

import {
  CAMERA_MAX_ZOOM_PER_SEC,
  CAMERA_TRAVEL_BASE_MS,
  framingFor,
  padRect,
  type CameraFocusRect,
} from "./camera-director";
import type { CameraEvent } from "./storyboard";
import type { WhiteboardAssetPlacement } from "./storyboard";
import type { Placement } from "./svg";
import { placementKey, WB_BUDGETS } from "./storyboard";
import type {
  SemanticBeat,
  SemanticPlan,
  StoryGraph,
  StoryGraphEntity,
} from "./semantic-contracts";
import { focalGroupForBeat } from "./story-graph";

/** Safe margins: 5% of each axis (the mandate's starting default). */
export const SEMANTIC_SAFE_MARGIN_RATIO = 0.05;
/** The hero's target height (fraction of board height). */
export const SEMANTIC_HERO_HEIGHT_RATIO = 0.42;
/** A satellite's target height. */
export const SEMANTIC_SATELLITE_HEIGHT_RATIO = 0.24;
/** A label's target height (rendered px — the text cap-height lands in
 *  the mandate's 36–48px primary-label band). */
export const SEMANTIC_LABEL_HEIGHT_PX = 56;
/** The minimum gap between content rects. */
export const SEMANTIC_RECT_GAP = 40;
/** Camera focus thresholds (beyond these the camera moves). */
export const SEMANTIC_CAMERA_CENTER_DELTA = 0.12;
export const SEMANTIC_CAMERA_ZOOM_DELTA = 0.18;
/** Max focus keys per act (after the establishing key). */
export const SEMANTIC_CAMERA_MAX_FOCUS_KEYS = 4;
/** The minimum camera travel (the mandate's ~0.6 s floor; the ceiling is
 *  the zoom-rate wall's own stretch — a slow push beats a refused doc). */
export const SEMANTIC_CAMERA_TRAVEL_MIN_MS = 600;

/** One composed act. */
export interface ActComposition {
  actId: string;
  sceneId: string;
  placements: WhiteboardAssetPlacement[];
  camera: CameraEvent[];
  focalRects: { beatId: string; rect: CameraFocusRect }[];
  /** The entity ids carried IN from the previous act (not re-placed). */
  carriedIn: string[];
  /** The board policy the scene rides. */
  boardMode: "clean" | "continuous";
  /** Entity rect registry (entity id → board rect) after composition. */
  entityRects: Record<string, CameraFocusRect>;
}

export interface SemanticCompositionInput {
  plan: SemanticPlan;
  graph: StoryGraph;
  /** The primary entity id (the pack's protagonist; null generic). */
  primaryEntityId: string | null;
  width: number;
  height: number;
  /** Entity → the library asset that draws it (resolved at scaffold). */
  assetOf: (entityId: string) => string | null;
  /** Entity → the generated label asset id (resolved at scaffold; absent
   *  when the entity has no label). */
  labelOf: (entityId: string) => string | null;
  /** Entity → the generated particle asset id (primitive resolution). */
  particleOf: (entityId: string) => string | null;
  viewBoxOf: (assetId: string) => { w: number; h: number } | null;
  /** The flow-arrow asset id (library). */
  arrowAssetId: string;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function rectOf(entity: StoryGraphEntity, pl: Placement, vb: { w: number; h: number }): CameraFocusRect {
  const w = vb.w * pl.scale;
  const h = vb.h * pl.scale;
  return { x0: pl.x, y0: pl.y, x1: pl.x + w, y1: pl.y + h };
}

function rectsIntersect(a: CameraFocusRect, b: CameraFocusRect, gap = 0): boolean {
  return a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1;
}

function unionRect(rects: CameraFocusRect[]): CameraFocusRect | null {
  if (rects.length === 0) return null;
  return {
    x0: Math.min(...rects.map((r) => r.x0)),
    y0: Math.min(...rects.map((r) => r.y0)),
    x1: Math.max(...rects.map((r) => r.x1)),
    y1: Math.max(...rects.map((r) => r.y1)),
  };
}

function rectCenter(r: CameraFocusRect): { x: number; y: number } {
  return { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
}

/** Compose every act of the plan. Pure. */
export function composeSemanticActs(input: SemanticCompositionInput): {
  acts: ActComposition[];
  diagnostics: string[];
} {
  const diagnostics: string[] = [];
  const { plan, graph, width, height } = input;
  const marginX = Math.round(width * SEMANTIC_SAFE_MARGIN_RATIO);
  const marginY = Math.round(height * SEMANTIC_SAFE_MARGIN_RATIO);
  const entityById = new Map(graph.entities.map((e) => [e.id, e]));

  // Cross-act rect registry: carried entities keep their previous rect.
  const entityRects = new Map<string, CameraFocusRect>();
  // Which entities were PLACED (drawn) per act — the carry chain is built
  // from PLACED rows only (a carried row is not a placement of its scene).
  const placedByAct = new Map<string, Set<string>>();
  const acts: ActComposition[] = [];

  for (let actIndex = 0; actIndex < plan.acts.length; actIndex++) {
    const act = plan.acts[actIndex];
    const sceneId = act.id;
    const beats = plan.beats.filter((b) => b.continuityGroupId === sceneId);
    if (beats.length === 0) continue;

    // The act's visible entities (graph truth), in DETERMINISTIC order:
    // previously-introduced first (they carry or re-seat). PURE ANCHOR
    // PARTS (a partOf entity with no drawing strategy) are not seated —
    // they ride their parent's anchors.
    const drawable = (e: StoryGraphEntity): boolean =>
      Boolean(input.assetOf(e.id) ?? input.particleOf(e.id)) ||
      (e.labelEmphasis === true && Boolean(input.labelOf(e.id)));
    const visibleEntities = graph.entities.filter((e) => e.scenes.includes(sceneId) && drawable(e));
    const prevActId = actIndex > 0 ? plan.acts[actIndex - 1].id : null;
    // THE CARRY LAW: only entities PLACED in the immediately previous act
    // can carry (the engine's BoardPolicy names the previous scene's
    // placement keys; a carried row is not a placement). An entity visible
    // earlier only through carries re-seats — a fresh, purposeful draw —
    // never a broken carry chain.
    const prevPlaced = prevActId ? placedByAct.get(prevActId) ?? new Set<string>() : new Set<string>();
    const carried = visibleEntities.filter((e) => prevPlaced.has(e.id));
    const fresh = visibleEntities.filter((e) => !carried.includes(e));
    const placedThisAct = new Set<string>();

    const placements: WhiteboardAssetPlacement[] = [];
    const carriedRects = carried
      .map((e) => entityRects.get(e.id))
      .filter((r): r is CameraFocusRect => Boolean(r));
    const usedRects: CameraFocusRect[] = [...carriedRects];
    let order = 0;

    // The act's title chip rides the top-left band (the written anchor of
    // the board — the scribe genre's scene label), drawn FIRST.
    const titleId = input.labelOf(sceneId);
    if (titleId) {
      const tvb = input.viewBoxOf(titleId);
      if (tvb) {
        const tScale = clamp(46 / tvb.h, 0.1, 4);
        const tPl: Placement = { x: marginX, y: marginY, scale: tScale, rotateDeg: 0 };
        placements.push({
          assetId: titleId,
          placementId: `${sceneId}-lbl`,
          placement: tPl,
          order: order++,
        });
        // The title's rect joins the union (the establish framing keeps
        // the board's written label in frame).
        usedRects.push({ x0: tPl.x, y0: tPl.y, x1: tPl.x + tvb.w * tScale, y1: tPl.y + tvb.h * tScale });
      }
    }

    const SAFE_W = width - 2 * marginX;
    const SAFE_H = height - 2 * marginY;
    const seatFor = (
      entity: StoryGraphEntity,
      slot: Placement,
      vb: { w: number; h: number }
    ): Placement => {
      // Bounded deterministic collision resolution: shift right, then
      // down, then compress scale — never silent (the gate reads rects).
      let p: Placement = { ...slot };
      let r = rectOf(entity, p, vb);
      for (let attempt = 0; attempt < 12; attempt++) {
        const clash = usedRects.some((u) => rectsIntersect(r, u, SEMANTIC_RECT_GAP));
        if (!clash) break;
        if (attempt % 3 === 0) p = { ...p, x: p.x + r.x1 - r.x0 + SEMANTIC_RECT_GAP };
        else if (attempt % 3 === 1) p = { ...p, x: slot.x, y: p.y + r.y1 - r.y0 + SEMANTIC_RECT_GAP };
        else p = { ...p, y: slot.y, scale: Math.max(0.12, p.scale * 0.8) };
        r = rectOf(entity, p, vb);
      }
      // THE SAFE-FRAME CLAMP: the collision walk may push a rect past the
      // 5% frame on a dense board — the final clamp pulls it back inside
      // (shrinking first when the rect is larger than the frame allows).
      let rw = r.x1 - r.x0;
      let rh = r.y1 - r.y0;
      if (rw > SAFE_W || rh > SAFE_H) {
        const shrink = Math.min(SAFE_W / Math.max(1, rw), SAFE_H / Math.max(1, rh));
        p = { ...p, scale: Math.max(0.08, p.scale * shrink) };
        r = rectOf(entity, p, vb);
        rw = r.x1 - r.x0;
        rh = r.y1 - r.y0;
      }
      if (p.x + rw > width - marginX) p = { ...p, x: Math.round(width - marginX - rw) };
      if (p.y + rh > height - marginY) p = { ...p, y: Math.round(height - marginY - rh) };
      if (p.x < marginX) p = { ...p, x: marginX };
      if (p.y < marginY) p = { ...p, y: marginY };
      r = rectOf(entity, p, vb);
      usedRects.push(r);
      return p;
    };

    const seatEntity = (entity: StoryGraphEntity, slot: { x: number; y: number }, targetHOverride?: number): boolean => {
      const assetId = input.assetOf(entity.id) ?? input.particleOf(entity.id);
      if (!assetId) {
        diagnostics.push(`entity "${entity.id}" has no drawable asset in act ${sceneId}`);
        return false;
      }
      const vb = input.viewBoxOf(assetId);
      if (!vb || vb.w <= 0 || vb.h <= 0) {
        diagnostics.push(`asset "${assetId}" has no usable viewBox (entity ${entity.id})`);
        return false;
      }
      const isHero = entity.id === input.primaryEntityId;
      const targetH =
        targetHOverride ??
        (isHero ? SEMANTIC_HERO_HEIGHT_RATIO : SEMANTIC_SATELLITE_HEIGHT_RATIO) * height;
      const scale = clamp(targetH / vb.h, 0.1, 6);
      const p = seatFor(entity, { x: slot.x, y: slot.y, scale, rotateDeg: 0 }, vb);
      const drawnRect = rectOf(entity, p, vb);
      placements.push({
        assetId,
        placementId: entity.id,
        placement: p,
        order: order++,
      });
      entityRects.set(entity.id, drawnRect);
      placedThisAct.add(entity.id);
      // The annotation mark rides ON the entity (labelEmphasis entities —
      // "chlorophyll inside the leaf" — are highlighted, never substituted).
      if (entity.labelEmphasis) {
        const markId = "fx-circle-mark";
        const mvb = input.viewBoxOf(markId);
        if (mvb) {
          const markScale = clamp(((vb.h * scale) * 0.9) / mvb.h, 0.1, 4);
          placements.push({
            assetId: markId,
            placementId: `${entity.id}-mark`,
            placement: {
              x: Math.round(p.x + (vb.w * scale - mvb.w * markScale) / 2),
              y: Math.round(p.y + (vb.h * scale - mvb.h * markScale) / 2),
              scale: markScale,
              rotateDeg: 0,
            },
            order: order++,
          });
        }
      }
      // The entity's label rides UNDER its rect — ABOVE when the board
      // has no room below (dense summary boards keep their labels).
      const labelId = input.labelOf(entity.id);
      if (labelId) {
        const lvb = input.viewBoxOf(labelId);
        if (lvb) {
          const labelScale = clamp(SEMANTIC_LABEL_HEIGHT_PX / lvb.h, 0.1, 4);
          const belowY = drawnRect.y1 + 14;
          const labelFitsBelow = belowY + lvb.h * labelScale <= height - marginY;
          const lp = seatFor(
            entity,
            {
              x: drawnRect.x0 + ((drawnRect.x1 - drawnRect.x0) - lvb.w * labelScale) / 2,
              y: labelFitsBelow ? belowY : drawnRect.y0 - 14 - lvb.h * labelScale,
              scale: labelScale,
              rotateDeg: 0,
            },
            lvb
          );
          placements.push({ assetId: labelId, placementId: `${entity.id}-lbl`, placement: lp, order: order++ });
        }
      }
      return true;
    };

    // Slot arithmetic per layout family.
    const contentW = width - 2 * marginX;
    const contentTop = marginY + Math.round(height * 0.14); // the act title band
    const contentBottom = height - marginY;
    const midY = Math.round((contentTop + contentBottom) / 2);

    const representation = act.representation;
    const newCount = fresh.length;
    const heroFirst = [...fresh].sort((a, b) => {
      const aHero = a.id === input.primaryEntityId ? 0 : 1;
      const bHero = b.id === input.primaryEntityId ? 0 : 1;
      if (aHero !== bHero) return aHero - bHero;
      return graph.entities.findIndex((e) => e.id === a.id) - graph.entities.findIndex((e) => e.id === b.id);
    });

    // THE DENSITY FLOOR: a board's rows/cols bound the satellite height —
    // N entities on one spine never render taller than their share of the
    // safe frame (the collision walk stays a safety net, not the layout).
    const densityHeight = (count: number, spanPx: number): number | undefined =>
      count > 1 ? Math.max(110, Math.min(height * SEMANTIC_SATELLITE_HEIGHT_RATIO, spanPx / count - 84)) : undefined;

    // THE CARRY-AWARE SEAT LAW: new content seats to the RIGHT of the
    // carried ink (the board accumulates left-to-right — the protagonist
    // stays, the new work flows beside it), never on top of it.
    const carriedRight = carriedRects.length > 0 ? Math.max(...carriedRects.map((r) => r.x1)) : 0;
    const freeX = carriedRight > 0 ? Math.max(marginX, Math.round(carriedRight + SEMANTIC_RECT_GAP)) : marginX;
    const freeW = width - marginX - freeX;

    if (representation === "equation") {
      // Inputs left column, outputs right column (deterministic split:
      // entities named as transform SOURCES left; the rest right). The
      // protagonist (the hero) seats BESIDE the columns, not inside one —
      // a 4-deep column reads as a list, not an equation.
      const transformSources = new Set(
        plan.beats
          .filter((b) => b.continuityGroupId === sceneId)
          .flatMap((b) => b.relationships.filter((r) => r.kind === "transforms" || r.kind === "causes").map((r) => r.from))
      );
      const hero = heroFirst.find((e) => e.id === input.primaryEntityId);
      const rest = heroFirst.filter((e) => e.id !== input.primaryEntityId);
      const left = rest.filter((e) => transformSources.has(e.id));
      const right = rest.filter((e) => !transformSources.has(e.id));
      const rows = Math.max(left.length, right.length);
      const rowH = densityHeight(rows, contentBottom - contentTop) ?? height * SEMANTIC_SATELLITE_HEIGHT_RATIO;
      if (hero) {
        seatEntity(hero, { x: freeX + Math.round(freeW * 0.02), y: midY - Math.round(height * SEMANTIC_HERO_HEIGHT_RATIO / 2) }, height * SEMANTIC_HERO_HEIGHT_RATIO);
      }
      const colLeftX = freeX + Math.round(freeW * (hero ? 0.3 : 0.1));
      const colRightX = freeX + Math.round(freeW * (hero ? 0.66 : 0.58));
      left.forEach((e, i) => {
        seatEntity(e, { x: colLeftX, y: contentTop + Math.round(((contentBottom - contentTop) * (i + 0.5)) / Math.max(1, left.length)) - 60 }, rowH);
      });
      right.forEach((e, i) => {
        seatEntity(e, { x: colRightX, y: contentTop + Math.round(((contentBottom - contentTop) * (i + 0.5)) / Math.max(1, right.length)) - 60 }, rowH);
      });
    } else if (representation === "process") {
      // Left-to-right spine in the FREE space (the introduced order =
      // narration order; the carried protagonist anchors the left).
      const stride = newCount > 1 ? freeW / newCount : freeW / 2;
      const spineH = densityHeight(newCount, freeW) ?? height * SEMANTIC_SATELLITE_HEIGHT_RATIO;
      heroFirst.forEach((e, i) => {
        seatEntity(e, { x: freeX + Math.round(stride * i + Math.max(0, stride * 0.5 - 120)), y: midY - Math.round(height * SEMANTIC_SATELLITE_HEIGHT_RATIO / 2) }, e.id === input.primaryEntityId ? undefined : Math.min(spineH, height * SEMANTIC_SATELLITE_HEIGHT_RATIO));
      });
    } else if (representation === "summary") {
      // Hub-and-spoke: the protagonist (or the first entity) centers; the
      // satellites ring it.
      const [hub, ...satellites] = heroFirst;
      if (hub) seatEntity(hub, { x: Math.round(width / 2 - (input.viewBoxOf(input.assetOf(hub.id) ?? "")?.w ?? 200) * 0.3), y: midY - Math.round(height * SEMANTIC_HERO_HEIGHT_RATIO / 2) - 30 });
      const ring = [
        { fx: 0.16, fy: 0.3 },
        { fx: 0.68, fy: 0.26 },
        { fx: 0.14, fy: 0.66 },
        { fx: 0.66, fy: 0.62 },
        { fx: 0.4, fy: 0.74 },
        { fx: 0.84, fy: 0.44 },
      ];
      satellites.forEach((e, i) => {
        const r = ring[i % ring.length];
        seatEntity(e, { x: marginX + Math.round(contentW * r.fx), y: contentTop + Math.round((contentBottom - contentTop) * r.fy) - 60 });
      });
    } else if (representation === "diagram") {
      // Hero center-left, satellites at the annotation corners.
      const [hero, ...satellites] = heroFirst;
      if (hero) seatEntity(hero, { x: Math.round(width * 0.3), y: midY - Math.round(height * SEMANTIC_HERO_HEIGHT_RATIO / 2) });
      const corners = [
        { fx: 0.62, fy: 0.2 },
        { fx: 0.72, fy: 0.52 },
        { fx: 0.6, fy: 0.78 },
      ];
      satellites.forEach((e, i) => {
        const c = corners[i % corners.length];
        seatEntity(e, { x: marginX + Math.round(contentW * c.fx), y: contentTop + Math.round((contentBottom - contentTop) * c.fy) - 60 });
      });
    } else {
      // illustration (default): hero left-center, satellites right column.
      const [hero, ...satellites] = heroFirst;
      if (hero) seatEntity(hero, { x: marginX + Math.round(contentW * 0.12), y: midY - Math.round(height * SEMANTIC_HERO_HEIGHT_RATIO / 2) });
      satellites.forEach((e, i) => {
        seatEntity(e, { x: marginX + Math.round(contentW * (0.58 + 0.12 * (i % 2))), y: contentTop + Math.round(((contentBottom - contentTop) * (i + 0.5)) / Math.max(1, satellites.length)) - 60 });
      });
    }

    // Flow arrows for THIS act's relationships (drawn after the entities;
    // connections BRIDGE nodes — they never join the collision set).
    const arrowVb = input.viewBoxOf(input.arrowAssetId);
    if (arrowVb) {
      const actBeats = beats;
      const rels = actBeats.flatMap((b) => b.relationships);
      const seen = new Set<string>();
      for (const rel of rels) {
        const key = `${rel.from}|${rel.kind}|${rel.to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const rectViaAnchor = (entityId: string): CameraFocusRect | null => {
          const direct = entityRects.get(entityId);
          if (direct) return direct;
          // THE PARENT-ANCHOR LAW: a partOf entity ("the roots") has no
          // rect of its own — its connections resolve through the parent's
          // rect at the part's anchor fraction.
          const node = entityById.get(entityId);
          const parentId = node?.partOf ?? null;
          return parentId ? entityRects.get(parentId) ?? null : null;
        };
        const fromRect = rectViaAnchor(rel.from);
        const toRect = rectViaAnchor(rel.to);
        if (!fromRect || !toRect) continue;
        const fromAnchor = rel.fromAnchor;
        const toAnchor = rel.toAnchor;
        const fromEntity = entityById.get(rel.from);
        const toEntity = entityById.get(rel.to);
        const anchorPoint = (rect: CameraFocusRect, entity: StoryGraphEntity | undefined, anchor: string | undefined): { x: number; y: number } => {
          let a = entity?.anchors.find((x) => x.name === anchor);
          if (!a && entity?.partOf) {
            // THE PARENT-ANCHOR LAW (read side): the part's anchor lives
            // on the parent asset ("the roots" anchor of the plant).
            a = entityById.get(entity.partOf)?.anchors.find((x) => x.name === anchor);
          }
          const fx = a ? a.x : 0.5;
          const fy = a ? a.y : 0.5;
          return { x: rect.x0 + (rect.x1 - rect.x0) * fx, y: rect.y0 + (rect.y1 - rect.y0) * fy };
        };
        const from = anchorPoint(fromRect, fromEntity, fromAnchor);
        const to = anchorPoint(toRect, toEntity, toAnchor);
        const dist = Math.hypot(to.x - from.x, to.y - from.y);
        if (dist < 120) continue; // too short to read — the labels connect
        const midX = (from.x + to.x) / 2;
        const midY2 = (from.y + to.y) / 2;
        const scale = clamp(dist / 620, 0.35, 1.5);
        const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
        const p: Placement = {
          x: Math.round(midX - (arrowVb.w * scale) / 2),
          y: Math.round(midY2 - (arrowVb.h * scale) / 2),
          scale,
          rotateDeg: Math.round(angle * 100) / 100,
        };
        placements.push({
          assetId: input.arrowAssetId,
          placementId: `flow-${rel.id}`,
          placement: p,
          order: order++,
        });
      }
    }

    // Camera: establish the act's full content, then purposeful focus keys.
    const allRects = [...usedRects];
    const fullRect = unionRect(allRects);
    const camera: CameraEvent[] = [];
    const focalRects: { beatId: string; rect: CameraFocusRect }[] = [];
    if (fullRect) {
      const est = framingFor(padRect(fullRect), width, height);
      camera.push({ startMs: 0, durationMs: 0, cx: est.cx, cy: est.cy, scale: est.scale });
      // Focus keys: one per DISTINCT focal group that meaningfully moves.
      let lastCenter = rectCenter(fullRect);
      let lastScale = est.scale;
      let focusCount = 0;
      for (const beat of beats) {
        const group = focalGroupForBeat(graph, beat);
        const rects = group
          .map((id) => entityRects.get(id))
          .filter((r): r is CameraFocusRect => Boolean(r));
        const beatRect = unionRect(rects);
        if (!beatRect) continue;
        focalRects.push({ beatId: beat.id, rect: beatRect });
        if (focusCount >= SEMANTIC_CAMERA_MAX_FOCUS_KEYS) continue;
        const center = rectCenter(beatRect);
        const framing = framingFor(padRect(beatRect), width, height);
        const centerDelta =
          Math.abs(center.x - lastCenter.x) / width + Math.abs(center.y - lastCenter.y) / height;
        const zoomDelta = Math.abs(framing.scale - lastScale);
        if (centerDelta < SEMANTIC_CAMERA_CENTER_DELTA && zoomDelta < SEMANTIC_CAMERA_ZOOM_DELTA) continue;
        const beatStartInScene = Math.max(
          1,
          Math.round((beat.startMs - act.startMs) + 400)
        );
        // THE ZOOM-RATE WALL (the validator's 0.4/s law) wins over the
        // travel band: an authored key's duration stretches until the
        // zoom rate passes — a slow push is the honest move, never a
        // refused document.
        const zoomRateFloorMs = Math.ceil((zoomDelta / CAMERA_MAX_ZOOM_PER_SEC) * 1000);
        const travel = Math.max(
          SEMANTIC_CAMERA_TRAVEL_MIN_MS,
          CAMERA_TRAVEL_BASE_MS + Math.round((centerDelta * width) / 1000) * 420,
          zoomRateFloorMs
        );
        camera.push({
          startMs: beatStartInScene,
          durationMs: travel,
          cx: framing.cx,
          cy: framing.cy,
          scale: framing.scale,
        });
        focusCount++;
        lastCenter = center;
        lastScale = framing.scale;
      }
    }

    const carriedIds = carried.map((e) => e.id);
    placedByAct.set(sceneId, placedThisAct);
    acts.push({
      actId: act.id,
      sceneId,
      placements,
      camera: camera.slice(0, WB_BUDGETS.cameraKeysPerScene),
      focalRects,
      carriedIn: carriedIds,
      boardMode: actIndex > 0 && carriedIds.length > 0 ? "continuous" : "clean",
      entityRects: Object.fromEntries([...entityRects.entries()]),
    });
  }

  return { acts, diagnostics };
}

/** The act's scene-level carry list: the PREVIOUS act's placement keys for
 *  entities that stay visible (the BoardPolicy.carryPlacements payload). */
export function carryPlacementsFor(
  acts: ActComposition[],
  index: number
): string[] {
  if (index <= 0) return [];
  const prev = acts[index - 1];
  const current = acts[index];
  if (!prev || !current) return [];
  const placedKeys = new Set(prev.placements.map(placementKey));
  return current.carriedIn
    .flatMap((entityId) => [entityId, `${entityId}-lbl`])
    .filter((key) => placedKeys.has(key));
}

/** Re-exported for the scaffold's scene narration field (the act's beats'
 *  text joined — the doc's narration mirrors the spoken content). */
export function actNarration(plan: SemanticPlan, actId: string): string {
  return plan.beats
    .filter((b) => b.continuityGroupId === actId)
    .map((b) => b.narrationText)
    .join(" ");
}

/** The beat's clock inside its scene (the scene clock offset the camera
 *  keys and gate read). */
export function beatSceneOffsetMs(plan: SemanticPlan, beat: SemanticBeat): number {
  const act = plan.acts.find((a) => a.id === beat.continuityGroupId);
  if (!act) return beat.startMs;
  return Math.max(0, beat.startMs - act.startMs);
}
