// GFX-SPRINT-05 — the camera planner (Phase 9).
//
// Object-relative camera targeting over the graphics engine's ONE
// world→screen law. Given a target bounding box, desired occupancy and the
// viewport:
//
//   zoom = min(availW / targetW, availH / targetH)   (clamped to the
//                                                     engine CAMERA_BOUNDS
//                                                     or the move's range)
//
// and the translation places the target anchor at the desired screen
// position via the compose.ts law (p' = center + zoom·(p − center) + t):
//
//   tx = screenX − centerX − zoom·(anchorX − centerX)
//   ty = screenY − centerY − zoom·(anchorY − centerY)
//
// Supported moves: establish · pushIn · track · detailReveal · pullBack ·
// matchCut · hold. Camera keys compile to the doc grammar's
// GraphicsCameraKeyframe[] (≤ cameraKeysMax, strictly ascending tMs,
// engine-curve eases — "glide", the measured camera-move curve, default).
//
// Parallax (the three-band model) lives in scene-graph.ts; the planner
// only marks whether a scene's technical geometry allows it.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import { CAMERA_BOUNDS, type GraphicsCameraKeyframe } from "../types";
import type { CameraMoveSpec, EaseIntent } from "./contracts";
import { EASING_POLICY } from "./contracts";
import { cameraMatrix, apply, invert, type Bounds, type Vec2 } from "./geometry";

export interface CameraPlanIssue {
  code: string;
  message: string;
}

export interface CameraState {
  zoom: number;
  tx: number;
  ty: number;
}

export interface CameraPlan {
  keys: GraphicsCameraKeyframe[];
  issues: CameraPlanIssue[];
}

const BOARD_CENTER = (w: number, h: number): Vec2 => [w / 2, h / 2];

/** The zoom law. occupancy 0..1 of the viewport; zoomRange defaults to the
 *  engine's CAMERA_BOUNDS. */
export function zoomForTarget(
  target: Bounds,
  boardW: number,
  boardH: number,
  occupancy: number,
  zoomRange: { min: number; max: number } = { min: CAMERA_BOUNDS.zoomMin, max: CAMERA_BOUNDS.zoomMax },
): number {
  const availW = boardW * Math.min(1, Math.max(0.01, occupancy));
  const availH = boardH * Math.min(1, Math.max(0.01, occupancy));
  const raw = Math.min(availW / Math.max(1e-6, target.width), availH / Math.max(1e-6, target.height));
  return Math.min(zoomRange.max, Math.max(zoomRange.min, raw));
}

/** The placement law — the camera translation that lands `anchor` at
 *  `screen` under `zoom`. */
export function cameraForAnchor(
  anchor: Vec2,
  screen: Vec2,
  zoom: number,
  boardW: number,
  boardH: number,
): CameraState {
  const [cx, cy] = BOARD_CENTER(boardW, boardH);
  return {
    zoom,
    tx: screen[0] - cx - zoom * (anchor[0] - cx),
    ty: screen[1] - cy - zoom * (anchor[1] - cy),
  };
}

/** World → screen through the exact #gcam law (the planner's parity check
 *  and the continuity module's shared projection). */
export function worldToScreen(p: Vec2, cam: CameraState, boardW: number, boardH: number): Vec2 {
  return apply(cameraMatrix(cam.zoom, cam.tx, cam.ty, boardW, boardH), p);
}

/** Screen → world (the continuity correction's inverse projection). */
export function screenToWorld(p: Vec2, cam: CameraState, boardW: number, boardH: number): Vec2 {
  return apply(invert(cameraMatrix(cam.zoom, cam.tx, cam.ty, boardW, boardH)), p);
}

function moveState(
  mv: CameraMoveSpec,
  atEnd: boolean,
  boardW: number,
  boardH: number,
): CameraState {
  const center = BOARD_CENTER(boardW, boardH);
  const zoomRange = mv.zoomRange ?? { min: CAMERA_BOUNDS.zoomMin, max: CAMERA_BOUNDS.zoomMax };
  const occupancy = mv.occupancy ?? 1;
  switch (mv.kind) {
    case "establish":
    case "hold": {
      if (mv.targetBounds !== undefined) {
        const z = zoomForTarget(mv.targetBounds, boardW, boardH, occupancy, zoomRange);
        const anchor = mv.targetAnchor ?? [mv.targetBounds.x + mv.targetBounds.width / 2, mv.targetBounds.y + mv.targetBounds.height / 2];
        return cameraForAnchor(anchor, mv.screenAnchor ?? center, z, boardW, boardH);
      }
      return { zoom: 1, tx: 0, ty: 0 };
    }
    case "pushIn":
    case "detailReveal": {
      if (mv.targetBounds === undefined) return { zoom: 1, tx: 0, ty: 0 };
      const z = zoomForTarget(mv.targetBounds, boardW, boardH, mv.kind === "detailReveal" ? Math.max(occupancy, 0.85) : occupancy, zoomRange);
      const anchor = mv.targetAnchor ?? [mv.targetBounds.x + mv.targetBounds.width / 2, mv.targetBounds.y + mv.targetBounds.height / 2];
      const startZoom = 1;
      if (!atEnd) return { zoom: startZoom, tx: 0, ty: 0 };
      return cameraForAnchor(anchor, mv.screenAnchor ?? center, z, boardW, boardH);
    }
    case "pullBack": {
      if (mv.targetBounds === undefined || !atEnd) return atEnd ? { zoom: 1, tx: 0, ty: 0 } : { zoom: zoomForTarget(mv.targetBounds ?? { x: 0, y: 0, width: boardW, height: boardH }, boardW, boardH, occupancy, zoomRange), tx: 0, ty: 0 };
      return { zoom: 1, tx: 0, ty: 0 };
    }
    case "track": {
      if (mv.targetAnchor === undefined) return { zoom: 1, tx: 0, ty: 0 };
      return cameraForAnchor(mv.targetAnchor, mv.screenAnchor ?? center, mv.zoomRange !== undefined ? mv.zoomRange.max : 1.6, boardW, boardH);
    }
    case "matchCut": {
      // The cut lands INSTANTLY: the end state IS the state (a 1-frame move).
      if (mv.targetBounds !== undefined) {
        const z = zoomForTarget(mv.targetBounds, boardW, boardH, occupancy, zoomRange);
        const anchor = mv.targetAnchor ?? [mv.targetBounds.x + mv.targetBounds.width / 2, mv.targetBounds.y + mv.targetBounds.height / 2];
        return cameraForAnchor(anchor, mv.screenAnchor ?? center, z, boardW, boardH);
      }
      return { zoom: 1, tx: 0, ty: 0 };
    }
  }
}

interface MoveWindow {
  mv: CameraMoveSpec;
  startMs: number;
  endMs: number;
  from: CameraState;
  to: CameraState;
  ease: string;
}

/** Compile the moves into doc camera keys (integer ms at the doc's fps).
 *  `initialState` — the previous scene's final camera state: a chained
 *  pushIn/track/pullBack CONTINUES it; establish/hold/matchCut declare
 *  their own state (a deliberate cut). */
export function planCamera(
  moves: readonly CameraMoveSpec[],
  fps: 24 | 30,
  boardW: number,
  boardH: number,
  durationFrames: number,
  initialState?: CameraState,
): CameraPlan {
  const issues: CameraPlanIssue[] = [];
  const frameMs = 1000 / fps;
  const sorted = [...moves].sort((a, b) => a.startFrame - b.startFrame || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const windows: MoveWindow[] = [];
  let prevEnd: CameraState = initialState ?? { zoom: 1, tx: 0, ty: 0 };
  for (const mv of sorted) {
    const startMs = Math.round(mv.startFrame * frameMs);
    const endMs = Math.round((mv.startFrame + mv.durationFrames) * frameMs);
    const from = mv.kind === "establish" || mv.kind === "hold" || mv.kind === "matchCut" ? moveState(mv, true, boardW, boardH) : prevEnd;
    const to = moveState(mv, true, boardW, boardH);
    const ease = EASING_POLICY[(mv.easing ?? "camera-glide") as EaseIntent] ?? "glide";
    windows.push({ mv, startMs, endMs, from, to, ease });
    prevEnd = to;
  }

  const keys: GraphicsCameraKeyframe[] = [];
  const push = (k: GraphicsCameraKeyframe): void => {
    const last = keys[keys.length - 1];
    if (last !== undefined && k.tMs === last.tMs) {
      // same-timestamp duplicate states collapse (the matchCut law rides
      // the validator's strict-ascend rule)
      keys[keys.length - 1] = k;
      return;
    }
    keys.push(k);
  };

  const totalMs = Math.round(durationFrames * frameMs);
  for (const w of windows) {
    push({ tMs: w.startMs, zoom: w.from.zoom, tx: w.from.tx, ty: w.from.ty, ease: "linear" });
    push({ tMs: w.endMs, zoom: w.to.zoom, tx: w.to.tx, ty: w.to.ty, ease: w.ease as GraphicsCameraKeyframe["ease"] });
  }
  if (keys.length === 0) {
    push({ tMs: 0, zoom: 1, tx: 0, ty: 0 });
    push({ tMs: totalMs, zoom: 1, tx: 0, ty: 0 });
  }
  const lastKey = keys[keys.length - 1];
  if (lastKey !== undefined && lastKey.tMs < totalMs) {
    push({ tMs: totalMs, zoom: lastKey.zoom, tx: lastKey.tx, ty: lastKey.ty });
  }

  if (keys.length > CAMERA_KEYS_MAX) {
    // Deterministic uniform resample onto the wall (the cameraKeysMax law).
    const resampled: GraphicsCameraKeyframe[] = [];
    for (let i = 0; i < CAMERA_KEYS_MAX; i++) {
      const t = Math.round((i / (CAMERA_KEYS_MAX - 1)) * totalMs);
      resampled.push({ tMs: t, ...cameraStateAt(keys, t) });
    }
    issues.push({ code: "CAM-010", message: `the camera plan sampled ${keys.length} keys onto the ${CAMERA_KEYS_MAX}-key wall` });
    return { keys: resampled, issues };
  }
  return { keys, issues };
}

export const CAMERA_KEYS_MAX = 16;

/** Linear-interpolated state at tMs (sampling only — the doc's own
 *  cameraAt does the eased evaluation at render). EXPORTED for the
 *  compiler's label-placement timing. */
export function cameraStateAt(keys: readonly GraphicsCameraKeyframe[], tMs: number): CameraState {
  if (keys.length === 0) return { zoom: 1, tx: 0, ty: 0 };
  if (tMs <= keys[0].tMs) return { zoom: keys[0].zoom, tx: keys[0].tx, ty: keys[0].ty };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (tMs >= a.tMs && tMs <= b.tMs) {
      const u = b.tMs === a.tMs ? 1 : (tMs - a.tMs) / (b.tMs - a.tMs);
      return {
        zoom: a.zoom + (b.zoom - a.zoom) * u,
        tx: a.tx + (b.tx - a.tx) * u,
        ty: a.ty + (b.ty - a.ty) * u,
      };
    }
  }
  const last = keys[keys.length - 1];
  return { zoom: last.zoom, tx: last.tx, ty: last.ty };
}
