// GFX-SPRINT-05 — object continuity across shots (Phase 8).
//
// The persistent semantic correspondence map between scenes: objects
// matched by explicit semantic IDs (then component anchors), their
// screen-space anchors computed through the SAME projection the renderer
// uses, and the ANCHOR CONTINUITY LAW — at most 2 px of unintended
// screen-position discontinuity at designated matched boundaries (the
// maxAnchorJumpPx, default 2).
//
// Policies (Phase 8):
//   interpolate  — the matched instance's target position is CORRECTED so
//                  its anchor lands exactly on the source's screen anchor
//                  under the target camera (no arbitrary path-point
//                  interpolation — transforms only);
//   crossfade    — the native crossfade transition rides the boundary;
//   mask-reveal  — the native iris (mask) transition rides the boundary;
//   matched-cut  — a hard cut with the anchor law still verified.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { ContinuitySpec, SceneSpec, SemanticProductionPlan } from "./contracts";
import type { AssetDefinition } from "./contracts";
import { buildSceneGraph, nodeScreenPoint, type CameraState, type SceneGraphNode } from "./scene-graph";
import { dist, type Vec2 } from "./geometry";
import { worldToScreen, type CameraPlanIssue } from "./camera-planner";

export interface ContinuityIssue {
  code: string;
  severity: "error" | "warning" | "review";
  fromSceneId: string;
  toSceneId: string;
  sourceId: string;
  targetId: string;
  message: string;
}

export interface AnchorFinding {
  sourceId: string;
  targetId: string;
  sourceScreen: Vec2;
  targetScreen: Vec2;
  jumpPx: number;
  pass: boolean;
}

export interface ContinuityResult {
  issues: ContinuityIssue[];
  /** Screen-anchor findings for every declared match (evidence). */
  anchors: AnchorFinding[];
  /** The position corrections the compiler applies for "interpolate"
   *  matches: targetInstanceId → corrected world position. */
  corrections: Map<string, Vec2>;
  /** The native transition entries the compiler appends per boundary. */
  transitions: Map<string, { type: "crossfade" | "iris"; frames: number }>;
}

/** The camera state at a scene boundary: the LAST key of the source
 *  (evaluated by planCamera) and the FIRST key of the target. The compiler
 *  supplies both CameraStates. */
export interface ContinuityInput {
  plan: SemanticProductionPlan;
  registry: ReadonlyMap<string, AssetDefinition>;
  /** sceneId → the boundary camera state (source end / target start). */
  cameraAt: (sceneId: string, boundary: "start" | "end") => CameraState;
}

function screenAnchorOfInstance(
  instanceId: string,
  scene: SceneSpec,
  cam: CameraState,
  registry: ReadonlyMap<string, AssetDefinition>,
  boardW: number,
  boardH: number,
  componentAnchor?: string,
): Vec2 | undefined {
  const graph = buildSceneGraph(scene.instances, (id) => registry.get(id));
  const node: SceneGraphNode | undefined = graph.nodes.get(instanceId);
  if (node === undefined) return undefined;
  const asset = node.asset;
  if (componentAnchor !== undefined) {
    const a = asset.anchors.find((n) => n.id === componentAnchor);
    if (a !== undefined) return nodeScreenPoint(node, a.position, cam, boardW, boardH);
  }
  // default: the instance pivot (its world origin)
  return nodeScreenPoint(node, [0, 0], cam, boardW, boardH);
}

/** Evaluate one continuity spec at its boundary. */
export function evaluateContinuity(
  spec: ContinuitySpec,
  input: ContinuityInput,
  boardW: number,
  boardH: number,
): ContinuityResult {
  const issues: ContinuityIssue[] = [];
  const anchors: AnchorFinding[] = [];
  const corrections = new Map<string, Vec2>();
  const transitions = new Map<string, { type: "crossfade" | "iris"; frames: number }>();

  const source = input.plan.scenes.find((s) => s.id === spec.fromSceneId);
  const target = input.plan.scenes.find((s) => s.id === spec.toSceneId);
  if (source === undefined || target === undefined) {
    issues.push({
      code: "CONT-010",
      severity: "error",
      fromSceneId: spec.fromSceneId,
      toSceneId: spec.toSceneId,
      sourceId: "*",
      targetId: "*",
      message: "a continuity spec names scenes that do not exist",
    });
    return { issues, anchors, corrections, transitions };
  }

  const sourceCam = input.cameraAt(spec.fromSceneId, "end");
  const targetCam = input.cameraAt(spec.toSceneId, "start");
  const maxJump = spec.maxAnchorJumpPx ?? 2;

  for (const match of spec.matches) {
    const sourceScreen = screenAnchorOfInstance(match.sourceId, source, sourceCam, input.registry, boardW, boardH, match.componentAnchor);
    const targetNode = target.instances.find((i) => i.id === match.targetId);
    const targetScreen = targetNode !== undefined
      ? screenAnchorOfInstance(match.targetId, target, targetCam, input.registry, boardW, boardH, match.componentAnchor)
      : undefined;

    if (sourceScreen === undefined || targetScreen === undefined || targetNode === undefined) {
      issues.push({
        code: "CONT-020",
        severity: "error",
        fromSceneId: spec.fromSceneId,
        toSceneId: spec.toSceneId,
        sourceId: match.sourceId,
        targetId: match.targetId,
        message: `a declared match cannot be resolved (${match.sourceId} → ${match.targetId})`,
      });
      continue;
    }

    const jump = dist(sourceScreen, targetScreen);
    anchors.push({
      sourceId: match.sourceId,
      targetId: match.targetId,
      sourceScreen,
      targetScreen,
      jumpPx: Math.round(jump * 1000) / 1000,
      pass: jump <= maxJump,
    });

    if (spec.policy === "interpolate") {
      // Correct the target's WORLD position so the anchor lands on the
      // source's screen anchor (transform-space correction, never path
      // interpolation): worldPos = screenToWorld(sourceScreen − offset).
      const graph = buildSceneGraph(target.instances, (id) => input.registry.get(id));
      const node = graph.nodes.get(match.targetId);
      if (node === undefined) continue;
      const asset = node.asset;
      let localOffset: Vec2 = [0, 0];
      if (match.componentAnchor !== undefined) {
        const a = asset.anchors.find((n) => n.id === match.componentAnchor);
        if (a !== undefined) localOffset = [a.position[0], a.position[1]];
      }
      // Screen the target anchor with the CORRECTED position: the camera
      // is fixed; we need world W such that screen(W + localOffset scaled)
      // = sourceScreen. Solve via the screen→world of
      // (sourceScreen − screen(currentWorld + offset)) added to currentWorld.
      const currentWorldScreenOffset = worldToScreen(
        [targetNode.position[0] + localOffset[0] * targetNode.scale[0],
         targetNode.position[1] + localOffset[1] * targetNode.scale[1]],
        targetCam,
        boardW,
        boardH,
      );
      // The camera matrix is pure uniform zoom + translation (no rotation),
      // so a SCREEN delta maps to a WORLD delta by the exact zoom factor —
      // a point-inverse would add the translation term (wrong for deltas).
      const deltaScreen: Vec2 = [sourceScreen[0] - currentWorldScreenOffset[0], sourceScreen[1] - currentWorldScreenOffset[1]];
      const deltaWorld: Vec2 = [deltaScreen[0] / targetCam.zoom, deltaScreen[1] / targetCam.zoom];
      corrections.set(match.targetId, [
        targetNode.position[0] + deltaWorld[0],
        targetNode.position[1] + deltaWorld[1],
      ]);
    }
  }

  if (spec.policy === "crossfade") {
    transitions.set(`${spec.fromSceneId}->${spec.toSceneId}`, { type: "crossfade", frames: 15 });
  } else if (spec.policy === "mask-reveal") {
    transitions.set(`${spec.fromSceneId}->${spec.toSceneId}`, { type: "iris", frames: 8 });
  }

  const failed = anchors.filter((a) => !a.pass);
  if (failed.length > 0) {
    issues.push({
      code: "CONT-030",
      severity: "error",
      fromSceneId: spec.fromSceneId,
      toSceneId: spec.toSceneId,
      sourceId: failed[0].sourceId,
      targetId: failed[0].targetId,
      message: `the anchor continuity law fails: ${failed.map((a) => `${a.sourceId}→${a.targetId} jumped ${a.jumpPx}px (> ${maxJump}px)`).join("; ")}`,
    });
  }

  return { issues, anchors, corrections, transitions };
}

export type { CameraPlanIssue };
