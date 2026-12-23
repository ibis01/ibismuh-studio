// GFX-SPRINT-05 — the semantic scene graph (Phase 3).
//
// The hierarchical graph the authoring subsystem places objects through:
// stable semantic ids, asset instances, parent-relative transforms,
// explicit layer ordering, semantic attachment points, and the THREE
// coordinate spaces (local / world / screen) the GFX-05 Phase 3 contract
// names.
//
// LAWS:
//   • worldMatrix = parentWorldMatrix × localMatrix — implemented with the
//     ONE Mat2D algebra in geometry.ts (SVG convention).
//   • screenMatrix = cameraMatrix × worldMatrix, where cameraMatrix is the
//     graphics engine's #gcam law verbatim (geometry.cameraMatrix) —
//     authoring math and render math are the same math.
//   • Screen-space instances (annotations) BYPASS the world camera: their
//     screen matrix is their world matrix (they live in screen units).
//   • Attachment points resolve through the SAME matrices visual placement
//     uses (Phase 3: "Calculate transformed attachment points using the
//     same matrix implementation used for visual placement").
//   • Parent cycles refuse at build time (validation also reports them —
//     this is the build-time tripwire).
//   • Depth bands carry the Phase-9 parallax factors; parallax scales the
//     camera-relative translation the band's nodes receive, and is OFF
//     wherever the plan disables it (technical geometry).
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { AssetDefinition, SceneInstance } from "./contracts";
import {
  apply,
  cameraMatrix,
  localTransform,
  mul,
  type Bounds,
  type Mat2D,
  type Vec2,
} from "./geometry";

export type SceneGraphIssue = {
  code: string;
  message: string;
};

export interface SceneGraphNode {
  instance: SceneInstance;
  asset: AssetDefinition;
  parent?: SceneGraphNode;
  children: SceneGraphNode[];
  /** depth-first index the paint order derives from (layer asc, then id). */
  order: number;
}

export interface SceneGraph {
  nodes: Map<string, SceneGraphNode>;
  /** Paint order: layer ascending, ties by instance id (deterministic). */
  paintOrder: SceneGraphNode[];
  issues: SceneGraphIssue[];
}

/** Build the graph for one scene. Refuses cycles and unresolved assets by
 *  reporting issues (and excluding the broken node) — never throwing. */
export function buildSceneGraph(
  instances: readonly SceneInstance[],
  resolveAsset: (assetId: string) => AssetDefinition | undefined,
): SceneGraph {
  const issues: SceneGraphIssue[] = [];
  const nodes = new Map<string, SceneGraphNode>();

  for (const inst of instances) {
    const asset = resolveAsset(inst.assetId);
    if (asset === undefined) {
      issues.push({ code: "GRAPH-001", message: `instance "${inst.id}" references unresolved asset "${inst.assetId}"` });
      continue;
    }
    nodes.set(inst.id, { instance: inst, asset, children: [], order: 0 });
  }
  for (const inst of instances) {
    const node = nodes.get(inst.id);
    if (node === undefined) continue;
    if (inst.parentId !== undefined) {
      const parent = nodes.get(inst.parentId);
      if (parent === undefined) {
        issues.push({ code: "GRAPH-002", message: `instance "${inst.id}" has unresolved parent "${inst.parentId}"` });
        continue;
      }
      if (inst.screenSpace === true) {
        issues.push({ code: "GRAPH-003", message: `screen-space instance "${inst.id}" must not nest under a parent` });
        continue;
      }
      node.parent = parent;
      parent.children.push(node);
    }
  }

  // Cycle tripwire (the validator reports AUTH-074 first; this is the
  // build-time defense that keeps worldMatrix() total).
  const state = new Map<string, 0 | 1 | 2>();
  const cycled = new Set<string>();
  const visit = (id: string, path: string[]): boolean => {
    const s = state.get(id) ?? 0;
    if (s === 1) {
      const start = path.indexOf(id);
      const loop = [...path.slice(start >= 0 ? start : 0), id];
      issues.push({ code: "GRAPH-004", message: `instance parent cycle: ${loop.join(" → ")}` });
      for (const n of loop) cycled.add(n);
      return true;
    }
    if (s === 2) return false;
    state.set(id, 1);
    const node = nodes.get(id);
    if (node !== undefined && node.instance.parentId !== undefined) {
      if (visit(node.instance.parentId, [...path, id])) return true;
    }
    state.set(id, 2);
    return false;
  };
  for (const id of nodes.keys()) visit(id, []);

  const inBrokenChain = (id: string): boolean => {
    let cur: string | undefined = id;
    while (cur !== undefined) {
      if (cycled.has(cur)) return true;
      cur = nodes.get(cur)?.instance.parentId;
    }
    return false;
  };

  // Paint order: layer asc, ties by id (the deterministic tie-break law).
  const paintOrder = [...nodes.values()]
    .filter((n) => !inBrokenChain(n.instance.id))
    .sort((a, b) =>
      a.instance.layer - b.instance.layer ||
      (a.instance.id < b.instance.id ? -1 : a.instance.id > b.instance.id ? 1 : 0),
    )
    .map((n, i) => ({ ...n, order: i }));

  return { nodes, paintOrder, issues };
}

/** The documented local matrix: the pivot lands exactly at `position`,
 *  rotation and scale act about it (geometry.localTransform — the Phase-3
 *  order law). */
export function nodeLocalMatrix(node: SceneGraphNode): Mat2D {
  const inst = node.instance;
  return localTransform(inst.position, inst.scale, inst.rotationDeg, inst.pivot ?? [0, 0]);
}

/** worldMatrix = parentWorld × local (computed iteratively up the chain —
 *  the graph is cycle-free by construction). */
export function nodeWorldMatrix(node: SceneGraphNode): Mat2D {
  const chain: SceneGraphNode[] = [];
  let cur: SceneGraphNode | undefined = node;
  while (cur !== undefined) {
    chain.push(cur);
    cur = cur.parent;
  }
  let m: Mat2D = [1, 0, 0, 1, 0, 0];
  for (let i = chain.length - 1; i >= 0; i--) {
    m = mul(m, nodeLocalMatrix(chain[i]));
  }
  return m;
}

/** The engine camera state shape (graphics/camera.ts GraphicsCameraState). */
export interface CameraState {
  zoom: number;
  tx: number;
  ty: number;
}

/** screenMatrix = cameraMatrix × worldMatrix; screen-space nodes bypass
 *  the camera (their world units ARE screen units). */
export function nodeScreenMatrix(
  node: SceneGraphNode,
  cam: CameraState,
  boardW: number,
  boardH: number,
): Mat2D {
  const world = nodeWorldMatrix(node);
  if (node.instance.screenSpace === true) return world;
  return mul(cameraMatrix(cam.zoom, cam.tx, cam.ty, boardW, boardH), world);
}

/** Transform an asset-local point (e.g. an attachment anchor) into world
 *  coordinates — through the SAME matrix implementation placement uses. */
export function nodeWorldPoint(node: SceneGraphNode, localPoint: Vec2): Vec2 {
  return apply(nodeWorldMatrix(node), localPoint);
}

/** Transform an asset-local point into screen coordinates. */
export function nodeScreenPoint(
  node: SceneGraphNode,
  localPoint: Vec2,
  cam: CameraState,
  boardW: number,
  boardH: number,
): Vec2 {
  return apply(nodeScreenMatrix(node, cam, boardW, boardH), localPoint);
}

/** The transformed attachment point by anchor id (Phase 3 contract). */
export function nodeAttachmentWorld(node: SceneGraphNode, anchorId: string): Vec2 | undefined {
  const anchor = node.asset.anchors.find((a) => a.id === anchorId);
  if (anchor === undefined) return undefined;
  return nodeWorldPoint(node, anchor.position);
}

/** The screen-space bounds hull of a node's asset geometry (viewBox) —
 *  the composition solver and camera planner's targeting input. */
export function nodeWorldBounds(node: SceneGraphNode): Bounds {
  const vb = node.asset.viewBox;
  const corners: Vec2[] = [
    [vb.x, vb.y],
    [vb.x + vb.width, vb.y],
    [vb.x + vb.width, vb.y + vb.height],
    [vb.x, vb.y + vb.height],
  ];
  const world = corners.map((c) => nodeWorldPoint(node, c));
  const xs = world.map((p) => p[0]);
  const ys = world.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

/** Phase-9 parallax factors (the suggested defaults). */
export const PARALLAX_FACTORS = {
  background: 0.25,
  midground: 0.6,
  foreground: 1.0,
} as const;

export function parallaxFactorOf(inst: SceneInstance): number {
  if (inst.parallax !== undefined) return inst.parallax;
  if (inst.screenSpace === true) return 1;
  return PARALLAX_FACTORS[inst.depth ?? "foreground"];
}

/** The parallax-shifted camera for a depth band: the band's translation
 *  scales by the factor (the subtle-depth-cue law). Disabled wherever the
 *  plan says so — technical geometry never parallaxes. */
export function cameraForBand(
  cam: CameraState,
  factor: number,
  parallaxEnabled: boolean,
): CameraState {
  if (!parallaxEnabled || factor === 1) return cam;
  const cxShift = cam.tx * factor;
  const cyShift = cam.ty * factor;
  return { zoom: cam.zoom, tx: cxShift, ty: cyShift };
}
