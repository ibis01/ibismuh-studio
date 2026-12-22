// GFX-SPRINT-05 — the asset compiler (Phase 4).
//
// The bridge between the authoring asset layer (nested VectorNode trees)
// and the doc grammar's flat element set (≤ GRAPHICS_BUDGETS.
// elementsPerScene shape elements per scene, one-level groups). It:
//   • flattens an asset's tree into typed path leaves;
//   • BAKES static instances' world transforms into their geometry
//     (placement identity) — the no-second-transform law: the doc carries
//     exactly one placement per element;
//   • keeps ANIMATED instances unbaked (placement carries position/scale/
//     rotation so tweens and enter/exit motions transform the element the
//     way the frame engine expects);
//   • merges style-compatible, non-animated elements across instances
//     (greedy, emission-order, deterministic) to respect the scene budget;
//   • resolves style-bible token references ("@token", "@token:light:0.2")
//     into concrete #rrggbb values at the very end.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import { GRAPHICS_BUDGETS, validGraphicsId } from "../types";
import { apply, type Mat2D } from "./geometry";
import type { ArtDirectionSpec } from "./contracts";
import type { PathCommand, VectorNode } from "./contracts";
import { resolveShade } from "./style-bible";
import { nodeWorldMatrix, type SceneGraphNode } from "./scene-graph";

export interface CompileIssue {
  code: string;
  message: string;
}

export interface ElementDraft {
  /** The doc element id (validGraphicsId-checked). */
  id: string;
  commands: PathCommand[];
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  /** The scene-graph node the draft came from (for target mapping). */
  instanceId: string;
  /** The VectorNode path id inside the asset. */
  nodeId: string;
  /** Animated instances stay unbaked; static ones bake + may merge. */
  animated: boolean;
}

export interface CompileInstanceOptions {
  /** Instance ids that carry motion events or label targets. */
  animatedIds: ReadonlySet<string>;
}

function flattenPaths(node: VectorNode, out: VectorNode[]): VectorNode[] {
  if (node.kind === "group") {
    for (const child of node.children) flattenPaths(child, out);
  } else {
    out.push(node);
  }
  return out;
}

/** Bake a matrix into typed path commands (every coordinate, exact). */
function bakeCommands(commands: readonly PathCommand[], m: Mat2D): PathCommand[] {
  return commands.map((c) => {
    if (c.cmd === "Z") return { cmd: "Z", coords: [] };
    const baked: number[] = [];
    for (let i = 0; i < c.coords.length; i += 2) {
      const [x, y] = apply(m, [c.coords[i], c.coords[i + 1]]);
      baked.push(x, y);
    }
    return { cmd: c.cmd, coords: baked };
  });
}

function styleKey(d: { fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }): string {
  return `${d.fill ?? "-"}|${d.stroke ?? "-"}|${d.strokeWidth ?? "-"}|${d.opacity ?? "-"}`;
}

/** Compile ONE instance into element drafts. Animated instances emit one
 *  draft per path (unbaked, placement-carrying); static instances bake
 *  their world matrix into the geometry. */
export function compileInstance(
  node: SceneGraphNode,
  animatedIds: ReadonlySet<string>,
  issues: CompileIssue[],
): ElementDraft[] {
  const { instance, asset } = node;
  const animated = instance.screenSpace === true || animatedIds.has(instance.id);
  const leaves = flattenPaths(asset.root, []);
  const drafts: ElementDraft[] = [];

  const nonuniform = instance.scale[0] !== instance.scale[1];
  if (animated && nonuniform) {
    issues.push({
      code: "AC-010",
      message: `instance "${instance.id}" is animated with nonuniform scale — the motion channels cannot express it; the geometry is baked and the animation rides the baked element`,
    });
  }

  const world: Mat2D = nodeWorldMatrix(node);
  for (const leaf of leaves) {
    if (leaf.kind !== "path") continue;
    const docId = elementId(instance.id, leaf.id);
    if (!validGraphicsId(docId)) {
      issues.push({ code: "AC-020", message: `element id "${docId}" violates the doc id law — the path is skipped` });
      continue;
    }
    const useBake = !animated || nonuniform;
    const commands = useBake ? bakeCommands(leaf.commands, world) : leaf.commands.slice();
    // The doc grammar's shapeCommandsMax wall — chunk SUBPATH-ALIGNED (every
    // chunk starts with M, so a chunk is never a headless polyline).
    const chunks = chunkBySubpath(commands, GRAPHICS_BUDGETS.shapeCommandsMax);
    chunks.forEach((chunk, ci) => {
      const chunkId = ci === 0 ? docId : `${docId}-${ci + 1}`;
      drafts.push({
        id: chunkId,
        commands: chunk,
        ...(leaf.fill !== undefined ? { fill: leaf.fill } : {}),
        ...(leaf.stroke !== undefined ? { stroke: leaf.stroke } : {}),
        ...(leaf.strokeWidth !== undefined ? { strokeWidth: leaf.strokeWidth } : {}),
        ...(leaf.opacity !== undefined ? { opacity: leaf.opacity } : {}),
        instanceId: instance.id,
        nodeId: leaf.id,
        animated: !useBake,
      });
    });
  }
  return drafts;
}

/** Split a typed command list into chunks of at most `max` commands, cut
 *  ONLY at subpath boundaries (before an M). A single subpath longer than
 *  `max` is its own (over-wall) chunk — the doc validator names it. */
function chunkBySubpath(commands: readonly PathCommand[], max: number): PathCommand[][] {
  const subpaths: PathCommand[][] = [];
  let current: PathCommand[] = [];
  for (const c of commands) {
    if (c.cmd === "M" && current.length > 0) {
      subpaths.push(current);
      current = [];
    }
    current.push(c);
  }
  if (current.length > 0) subpaths.push(current);
  const chunks: PathCommand[][] = [];
  let bucket: PathCommand[] = [];
  for (const sp of subpaths) {
    if (sp.length > max) {
      if (bucket.length > 0) {
        chunks.push(bucket);
        bucket = [];
      }
      chunks.push(sp);
      continue;
    }
    if (bucket.length + sp.length > max) {
      chunks.push(bucket);
      bucket = [];
    }
    bucket.push(...sp);
  }
  if (bucket.length > 0) chunks.push(bucket);
  return chunks;
}

/** The doc element id law: instance id + the asset's full node path
 *  (slash-joined to dashes — sibling paths like window-front-1/frame and
 *  window-front-2/frame must NEVER collide), ≤ 64 chars (long tails are
 *  hashed into the budget deterministically). */
export function elementId(instanceId: string, nodeId: string): string {
  const raw = `${instanceId}.${nodeId.replaceAll("/", "-")}`;
  if (raw.length <= 64) return raw;
  let h = 0;
  for (let i = 0; i < raw.length; i++) {
    h = (Math.imul(h, 31) + raw.charCodeAt(i)) >>> 0;
  }
  return `${raw.slice(0, 48)}-${h.toString(36)}`;
}

/** Merge style-compatible, non-animated drafts (greedy, emission order)
 *  so a scene respects the doc grammar's elements-per-scene wall.
 *  `budget` defaults to the grammar's wall. */
export function mergeDrafts(
  drafts: readonly ElementDraft[],
  budget: number = GRAPHICS_BUDGETS.elementsPerScene,
): { merged: ElementDraft[]; issues: CompileIssue[] } {
  const issues: CompileIssue[] = [];
  const out: ElementDraft[] = [];
  const byKey = new Map<string, ElementDraft>();
  for (const d of drafts) {
    if (d.animated) {
      out.push(d);
      continue;
    }
    const key = styleKey(d);
    const host = byKey.get(key);
    if (host === undefined || host.commands.length + d.commands.length > GRAPHICS_BUDGETS.shapeCommandsMax) {
      const copy: ElementDraft = { ...d, commands: d.commands.slice() };
      out.push(copy);
      byKey.set(key, copy);
    } else {
      host.commands.push(...d.commands);
    }
  }
  if (out.length > budget) {
    issues.push({
      code: "AC-030",
      message: `the scene compiles to ${out.length} elements — over the doc grammar's wall (${budget}); reduce the cast or split the scene`,
    });
  }
  return { merged: out, issues };
}

/** Resolve token references into concrete colors + drop empty drafts. */
export function finalizeDrafts(drafts: readonly ElementDraft[], style: ArtDirectionSpec): ElementDraft[] {
  const out: ElementDraft[] = [];
  for (const d of drafts) {
    if (d.commands.length === 0) continue;
    out.push({
      ...d,
      ...(d.fill !== undefined ? { fill: resolveShade(style, d.fill) } : {}),
      ...(d.stroke !== undefined ? { stroke: resolveShade(style, d.stroke) } : {}),
    });
  }
  return out;
}
