// GFX-SPRINT-05 — the DOCUMENT COMPILER (Phase 14).
//
// The ONE public entry point the benchmark rides:
//
//   compileVisualProduction(plan, style, registry) → CompilationResult
//
// The deterministic pipeline per scene: scene graph → composition solve →
// asset compile (bake/merge/finalize) → motion compile (enter/tweens/exit/
// emphasis through the doc grammar's OWN motion semantics) → camera keys →
// typography (screen-space labels) → GraphicsScene → validateGraphicsDoc →
// the visual-QA sweep → the creative pass. The native graphics document is
// the OUTPUT — never a second renderer, never a custom render path.
//
//PURE at the core: compilation itself is fs-free; the RESULT carries
// everything the production lane needs (doc + manifest + graph + schedule
// + quality report + reproducibility metadata).
// ---------------------------------------------------------------------------
import {
  validateGraphicsDoc,
  validGraphicsId,
  type GraphicsDoc,
  type GraphicsElement,
  type GraphicsScene,
  type ElementMotion,
  type ElementTween,
} from "../types";
import { qaReport } from "../visual-qa";
import type {
  ArtDirectionSpec,
  LabelSpec,
  MotionEvent,
  SemanticProductionPlan,
} from "./contracts";
import { EASING_POLICY } from "./contracts";
import type { AssetRegistry } from "./asset-registry";
import { compileInstance, finalizeDrafts, mergeDrafts, type CompileIssue, type ElementDraft } from "./asset-compiler";
import { buildSceneGraph, nodeWorldBounds, nodeWorldMatrix, type SceneGraphNode } from "./scene-graph";
import { decomposeTrs } from "./geometry";
import { animatedInstanceIds, scheduleEvents } from "./choreography";
import { cameraStateAt, planCamera } from "./camera-planner";
import { evaluateContinuity } from "./continuity";
import { captionBarFinding, bandFor, effectiveLabelSizePx, placeSceneLabels } from "./typography";
import { solveComposition } from "./composition-solver";
import { resolveColor } from "./style-bible";
import { creativePass } from "./creative-qa";
import { validatePlan, type ValidationIssue } from "./validation";

export const AUTHORING_COMPILER_VERSION = "gfx05-1.0.0";

export interface QualityFinding {
  code: string;
  severity: "error" | "warning" | "review";
  sceneId: string;
  entityIds: string[];
  frameRange: [number, number];
  evidence: string;
  suggestedRepair: string;
}

export interface CompilationResult {
  /** The native graphics document — null when plan validation refused. */
  doc: GraphicsDoc | null;
  assetManifest: ReturnType<AssetRegistry["manifest"]>;
  sceneGraphs: Record<string, { instanceCount: number; issues: { code: string; message: string }[] }>;
  motionSchedule: Record<string, { eventId: string; targetId: string; property: string; startFrame: number; endFrame: number; purpose: string }[]>;
  qualityReport: {
    planIssues: ValidationIssue[];
    compileIssues: { sceneId: string; issues: CompileIssue[] }[];
    docErrors: string[];
    docWarnings: string[];
    qaFindings: { code: string; severity: string; sceneId?: string; evidence: string }[];
    creativeFindings: QualityFinding[];
    continuityAnchors: { fromSceneId: string; toSceneId: string; sourceId: string; targetId: string; jumpPx: number; pass: boolean }[];
  };
  reproducibility: {
    compilerVersion: string;
    planHash: string;
    styleHash: string;
    registryFingerprint: string;
    fps: 24 | 30;
    frameCount: number;
    width: number;
    height: number;
  };
}

/** A stable JSON stringify (keys sorted) for the reproducibility hashes. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      const entries = Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return Object.fromEntries(entries);
    }
    return v;
  });
}

function hash(s: string): string {
  // FNV-1a 64-bit-ish (two 32-bit lanes) — deterministic, dependency-free.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

// ---------------------------------------------------------------------------
// Motion compile
// ---------------------------------------------------------------------------

const motionOf = (ev: MotionEvent, durationMs: number, delayMs: number): ElementMotion => ({
  kind: enterKindOf(ev),
  durationMs,
  delayMs,
  ease: EASING_POLICY[ev.easing] as ElementMotion["ease"],
});

function enterKindOf(ev: MotionEvent): ElementMotion["kind"] {
  if (ev.property === "opacity") return "fade";
  if (ev.property === "scale" || ev.property === "scale.x" || ev.property === "scale.y") return "pop";
  if (ev.property === "progress") return "draw";
  if (ev.property === "position.y") return "rise";
  if (ev.property === "position.x") return "slide";
  return "fade";
}

function tweenOf(
  ev: MotionEvent,
  basePosition: readonly [number, number],
  baseScale: number,
  frameMs: number,
  durationMs: number,
  delayMs: number,
): ElementTween | undefined {
  const ease = EASING_POLICY[ev.easing] as import("../types").GraphicsEase;
  const key = (tMs: number, value: number): { tMs: number; value: number; ease?: import("../types").GraphicsEase } =>
    ease !== "linear" ? { tMs, value, ease } : { tMs, value };
  const channels: ElementTween["channels"] = [];
  if (ev.property === "position.x" || ev.property === "position.y") {
    if (ev.waypoints !== undefined && ev.waypoints.length >= 2) {
      const steps = Math.min(ev.waypoints.length * 3, 16);
      const n = Math.max(2, Math.min(steps, 15));
      const dxKeys: { tMs: number; value: number }[] = [];
      const dyKeys: { tMs: number; value: number }[] = [];
      for (let s = 0; s <= n; s++) {
        const t = s / n;
        const seg = Math.min(Math.floor(t * (ev.waypoints.length - 1)), ev.waypoints.length - 2);
        const local = ev.waypoints.length > 2 ? t * (ev.waypoints.length - 1) - seg : t;
        const a = ev.waypoints[seg];
        const b = ev.waypoints[seg + 1];
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const u = 1 - local;
        const px = u * u * a[0] + 2 * u * local * mx + local * local * b[0];
        const py = u * u * a[1] + 2 * u * local * my + local * local * b[1];
        dxKeys.push(key(Math.round(t * durationMs), Math.round((px - basePosition[0]) * 1000) / 1000));
        dyKeys.push(key(Math.round(t * durationMs), Math.round((py - basePosition[1]) * 1000) / 1000));
      }
      channels.push({ channel: "dx", keys: dxKeys }, { channel: "dy", keys: dyKeys });
    } else if (ev.property === "position.x") {
      channels.push(
        { channel: "dx", keys: [key(0, ev.from - basePosition[0]), key(durationMs, ev.to - basePosition[0])] },
      );
    } else if (ev.property === "position.y") {
      channels.push(
        { channel: "dy", keys: [key(0, ev.from - basePosition[1]), key(durationMs, ev.to - basePosition[1])] },
      );
    }
  } else if (ev.property === "rotation") {
    channels.push({ channel: "rotateDeg", keys: [key(0, 0), key(durationMs, ev.to - ev.from)] });
  } else if (ev.property === "scale" || ev.property === "scale.x" || ev.property === "scale.y") {
    channels.push({ channel: "scale", keys: [key(0, ev.from / baseScale), key(durationMs, ev.to / baseScale)] });
  } else if (ev.property === "opacity") {
    channels.push({ channel: "opacity", keys: [key(0, ev.from), key(durationMs, ev.to)] });
  } else if (ev.property === "progress") {
    channels.push({ channel: "progress", keys: [key(0, ev.from), key(durationMs, ev.to)] });
  }
  if (channels.length === 0) return undefined;
  void frameMs;
  return { delayMs, durationMs, channels };
}

// ---------------------------------------------------------------------------
// Label compile
// ---------------------------------------------------------------------------

const LABEL_KIND: Record<LabelSpec["level"], GraphicsElement["kind"]> = {
  primaryTitle: "headline",
  secondaryTitle: "subhead",
  technicalLabel: "bullet",
  caption: "bullet",
};

// ---------------------------------------------------------------------------
// THE ENTRY POINT
// ---------------------------------------------------------------------------

export function compileVisualProduction(
  plan: SemanticProductionPlan,
  style: ArtDirectionSpec,
  registry: AssetRegistry,
): CompilationResult {
  const frameMs = 1000 / plan.fps;
  const boardW = plan.width;
  const boardH = plan.height;

  const planIssues = validatePlan({ plan, registry: registry.view() });
  const planErrors = planIssues.filter((i) => i.severity === "error");
  const assetManifest = registry.manifest();

  const reproducibility = {
    compilerVersion: AUTHORING_COMPILER_VERSION,
    planHash: hash(stableJson(plan)),
    styleHash: hash(stableJson(style)),
    registryFingerprint: hash(stableJson(registry.list().map((a) => ({ id: a.id, version: a.version })))),
    fps: plan.fps,
    frameCount: plan.frameCount,
    width: plan.width,
    height: plan.height,
  };

  if (planErrors.length > 0) {
    return {
      doc: null,
      assetManifest,
      sceneGraphs: {},
      motionSchedule: {},
      qualityReport: {
        planIssues,
        compileIssues: [],
        docErrors: [],
        docWarnings: [],
        qaFindings: [],
        creativeFindings: planErrors.map((e) => ({
          code: e.code,
          severity: "error" as const,
          sceneId: "*",
          entityIds: [],
          frameRange: [0, plan.frameCount] as [number, number],
          evidence: e.message,
          suggestedRepair: "fix the plan defect named by the AUTH-### finding",
        })),
        continuityAnchors: [],
      },
      reproducibility,
    };
  }

  const compileIssues: { sceneId: string; issues: CompileIssue[] }[] = [];
  const sceneGraphs: CompilationResult["sceneGraphs"] = {};
  const motionSchedule: CompilationResult["motionSchedule"] = {};
  const creativeFindings: QualityFinding[] = [];
  const continuityAnchors: CompilationResult["qualityReport"]["continuityAnchors"] = [];

  const scenes: GraphicsScene[] = [];

  // ONE chained camera pass over all scenes (a pushIn/track/pullBack first
  // move CONTINUES the previous scene's final camera state - the Shot-1 to
  // Shot-2 approach rides one continuous move across the boundary;
  // establish/hold/matchCut moves declare their own state - a deliberate
  // cut). The map feeds the continuity evaluation AND the scene compile -
  // one camera truth.
  const cameraPlans = new Map<string, import("./camera-planner").CameraPlan>();
  {
    let prevEnd: { zoom: number; tx: number; ty: number } | undefined = undefined;
    for (const scene of plan.scenes) {
      const camPlan = planCamera(scene.camera?.moves ?? [], plan.fps, boardW, boardH, scene.durationFrames, prevEnd);
      cameraPlans.set(scene.id, camPlan);
      const last = camPlan.keys[camPlan.keys.length - 1];
      prevEnd = last !== undefined ? { zoom: last.zoom, tx: last.tx, ty: last.ty } : prevEnd;
    }
  }

  // Continuity first: corrections per target scene + native transitions.
  const correctionsByScene = new Map<string, Map<string, [number, number]>>();
  for (const spec of plan.continuity) {
    const camAt = (sceneId: string, boundary: "start" | "end"): { zoom: number; tx: number; ty: number } => {
      const keys = cameraPlans.get(sceneId)?.keys ?? [];
      if (keys.length === 0) return { zoom: 1, tx: 0, ty: 0 };
      const k = boundary === "start" ? keys[0] : keys[keys.length - 1];
      return { zoom: k.zoom, tx: k.tx, ty: k.ty };
    };
    const result = evaluateContinuity(spec, { plan, registry: registry.view(), cameraAt: camAt }, boardW, boardH);
    for (const issue of result.issues) {
      creativeFindings.push({
        code: issue.code,
        severity: issue.severity,
        sceneId: issue.toSceneId,
        entityIds: [issue.sourceId, issue.targetId],
        frameRange: [0, plan.frameCount],
        evidence: issue.message,
        suggestedRepair: "apply the continuity correction or declare the allowance explicitly",
      });
    }
    for (const a of result.anchors) {
      continuityAnchors.push({
        fromSceneId: spec.fromSceneId,
        toSceneId: spec.toSceneId,
        sourceId: a.sourceId,
        targetId: a.targetId,
        jumpPx: a.jumpPx,
        pass: a.pass,
      });
    }
    if (result.corrections.size > 0) {
      const existing = correctionsByScene.get(spec.toSceneId) ?? new Map<string, [number, number]>();
      for (const [id, pos] of result.corrections) existing.set(id, [pos[0], pos[1]]);
      correctionsByScene.set(spec.toSceneId, existing);
    }
    // Native transition entries can only PREFIX boundaries in the doc
    // grammar (entry b joins scene b and b+1; a shorter array leaves later
    // boundaries hard cuts) — a late crossfade cannot ride that shape, so
    // crossfade/mask-reveal policies at LATE boundaries render as the
    // controlled hard cut the storyboard declares. The continuity anchors
    // remain the verified evidence.
    void result.transitions;
  }

  let frameCursor = 0;

  for (const scene of plan.scenes) {
    const sceneStartFrame = frameCursor;
    const corrections = correctionsByScene.get(scene.id);
    const instances = corrections !== undefined
      ? scene.instances.map((i) => {
          const c = corrections.get(i.id);
          return c !== undefined ? { ...i, position: c } : i;
        })
      : scene.instances;

    // 1. Scene graph
    const graph = buildSceneGraph(instances, (id) => registry.get(id));
    sceneGraphs[scene.id] = {
      instanceCount: graph.nodes.size,
      issues: graph.issues,
    };
    if (graph.issues.length > 0) {
      compileIssues.push({ sceneId: scene.id, issues: graph.issues.map((i) => ({ code: i.code, message: i.message })) });
    }

    // 2. Composition solve (subjects re-placed; the decision's cost rides
    //    the report). A solver failure is a REVIEW finding — the authored
    //    positions stand (never silently "fixed").
    const entityOf = (id: string): import("./contracts").SemanticEntity | undefined => plan.entities.find((e) => e.id === id);
    const localBounds = new Map<string, import("./geometry").Bounds>();
    for (const node of graph.nodes.values()) {
      localBounds.set(node.instance.id, node.asset.viewBox);
    }
    // The camera-led diagram archetypes place their cast THROUGH the
    // camera plan (authored positions are load-bearing: cables terminate
    // on terminal anchors, cutaways frame exact bands) — the solver owns
    // the scene-led cast archetypes only.
    const cameraLed = scene.archetype === "technical-cutaway" ||
      scene.archetype === "exploded-diagram" ||
      scene.archetype === "process-flow" ||
      scene.archetype === "comparison" ||
      // a camera move with targetBounds OWNS the framing — the authored
      // cast is load-bearing (the cables, the parent chains, the continuity
      // anchors were all derived from it)
      (scene.camera?.moves ?? []).some((m) => m.targetBounds !== undefined);
    const solve = cameraLed
      ? { ok: true as const, decision: { id: "camera-led-cast", placements: new Map(), subjectBounds: { x: 0, y: 0, width: 0, height: 0 }, penalties: { focalPlacement: 0, hierarchy: 0, labelReadability: 0, alignment: 0, balance: 0, continuity: 0 }, cost: 0 }, candidatesEvaluated: 0 }
      : solveComposition({
        plan,
        scene,
        entityOf,
        localBounds,
        board: { width: boardW, height: boardH },
        safeMarginPx: style.safeMarginPx,
      });
    const instanceById = new Map(instances.map((i) => [i.id, i]));
    if (solve.ok) {
      for (const [id, placement] of solve.decision.placements) {
        const inst = instanceById.get(id);
        if (inst !== undefined) {
          inst.position = placement.position;
          inst.scale = placement.scale;
        }
      }
    } else {
      creativeFindings.push({
        code: solve.code,
        severity: "review",
        sceneId: scene.id,
        entityIds: scene.instances.filter((i) => entityOf(i.semanticId)?.role === "subject").map((i) => i.id),
        frameRange: [sceneStartFrame, sceneStartFrame + scene.durationFrames],
        evidence: `${solve.message}: ${solve.conflictingConstraints.join("; ")}`,
        suggestedRepair: "re-scale the subject cast or widen the archetype's candidate regions",
      });
    }

    // 3. Motion schedule
    const schedule = scheduleEvents(scene.events);
    if (schedule.issues.length > 0) {
      compileIssues.push({ sceneId: scene.id, issues: schedule.issues.map((i) => ({ code: i.code, message: i.message })) });
    }
    motionSchedule[scene.id] = schedule.scheduled.map((s) => ({
      eventId: s.event.id,
      targetId: s.event.targetId,
      property: s.event.property,
      startFrame: s.start,
      endFrame: s.end,
      purpose: s.event.purpose,
    }));
    const animatedIds = animatedInstanceIds(scene.events, instances);
    for (const label of scene.labels) {
      if (label.targetId !== undefined) animatedIds.add(label.targetId);
    }

    // events grouped per target
    const eventsByTarget = new Map<string, { ev: MotionEvent; start: number; end: number }[]>();
    for (const s of schedule.scheduled) {
      const list = eventsByTarget.get(s.event.targetId) ?? [];
      list.push({ ev: s.event, start: s.start, end: s.end });
      eventsByTarget.set(s.event.targetId, list);
    }

    // 4. Asset compile → drafts
    const sceneIssueBucket: { sceneId: string; issues: CompileIssue[] } = { sceneId: scene.id, issues: [] };
    const drafts: ElementDraft[] = [];
    for (const node of graph.paintOrder) {
      drafts.push(...compileInstance(node, animatedIds, sceneIssueBucket.issues));
    }
    const { merged, issues: mergeIssues } = mergeDrafts(drafts, 32);
    if (sceneIssueBucket.issues.length > 0 || mergeIssues.length > 0) {
      compileIssues.push({ sceneId: scene.id, issues: [...sceneIssueBucket.issues, ...mergeIssues] });
    }
    const finalDrafts = finalizeDrafts(merged, style);

    // 5. Elements (animated: placement-carrying; baked: identity placement)
    const elements: GraphicsElement[] = [];
    const labelTargets = new Map<string, LabelSpec[]>();
    for (const lb of scene.labels) {
      if (lb.targetId !== undefined) {
        const list = labelTargets.get(lb.targetId) ?? [];
        list.push(lb);
        labelTargets.set(lb.targetId, list);
      }
    }

    const shapeCount = finalDrafts.length;
    for (const d of finalDrafts) {
      const inst = instanceById.get(d.instanceId);
      if (inst === undefined) continue;
      const isAnimated = d.animated;
      // Animated elements carry their WORLD transform in the placement
      // (parent chains included — the array rides the house's 1.44x) so the
      // unbaked asset-local geometry renders exactly where the scene graph
      // put it; the tween channels then offset from that truth.
      const worldOf = nodeWorldMatrix(graph.nodes.get(d.instanceId) ?? graph.paintOrder[0]);
      const dec = decomposeTrs(worldOf);
      const at = isAnimated
        ? { x: dec.x, y: dec.y, scale: dec.scale, rotateDeg: dec.rotationDeg }
        : { x: 0, y: 0, scale: 1, rotateDeg: 0 };
      const elementIdSafe = validGraphicsId(d.id) ? d.id : `el${elements.length}`;
      const el: GraphicsElement = {
        id: elementIdSafe,
        kind: "shape",
        at,
        shape: {
          kind: "path",
          commands: d.commands.map((c) => ({ cmd: c.cmd, coords: [...c.coords] })),
          ...(d.stroke !== undefined ? { stroke: d.stroke } : {}),
          ...(d.fill !== undefined ? { fill: d.fill } : {}),
          ...(d.strokeWidth !== undefined ? { strokeWidth: d.strokeWidth } : {}),
        },
        enter: { kind: "fade", durationMs: 42, delayMs: 0, ease: "linear" },
        ...(d.opacity !== undefined ? { opacity: d.opacity } : {}),
      };
      // choreography: enter / tweens / exit / emphasis
      const evts = eventsByTarget.get(d.instanceId) ?? [];
      for (const { ev, start } of evts) {
        if (ev.purpose === "entrance") {
          el.enter = motionOf(ev, Math.max(1, Math.round(ev.durationFrames * frameMs)), Math.round(start * frameMs));
          break;
        }
      }
      for (const { ev, start, end } of evts) {
        if (ev.purpose === "exit") {
          const m = motionOf(ev, Math.max(1, Math.round(ev.durationFrames * frameMs)), Math.round(start * frameMs));
          el.exit = { ...m, kind: enterKindOf(ev) };
          break;
        }
        if (ev.purpose === "emphasis" && (ev.property === "scale" || ev.property === "scale.x" || ev.property === "scale.y")) {
          // the compatibility-table law: shapes pulse via "grow"; text via "pop"
          el.emphasis = { kind: el.kind === "shape" ? "grow" : "pop", durationMs: Math.max(1, Math.round(ev.durationFrames * frameMs)), delayMs: Math.round(start * frameMs), ease: EASING_POLICY[ev.easing] as ElementMotion["ease"] };
          break;
        }
        if (el.tweens === undefined && (ev.purpose === "movement" || ev.purpose === "energy-flow" || ev.purpose === "continuity")) {
          const tween = tweenOf(
            ev,
            [at.x, at.y],
            inst.scale[0],
            frameMs,
            Math.max(1, Math.round((end - start) * frameMs)),
            Math.round(start * frameMs),
          );
          if (tween !== undefined) el.tweens = [tween];
        }
      }
      elements.push(el);
    }

    // 6. Typography - screen-space labels, each placed against the camera
    //    state at ITS reveal moment (the target's entrance end; default 0).
    const camPlan = cameraPlans.get(scene.id) ?? { keys: [], issues: [] };
    const sceneMsTotal = Math.round(scene.durationFrames * frameMs);
    const cameraAtMs = (tMs: number): { zoom: number; tx: number; ty: number } => cameraStateAt(camPlan.keys, tMs);
    const revealMsOf = (instanceId: string | undefined): number => {
      if (instanceId === undefined) return 0;
      const evts = eventsByTarget.get(instanceId) ?? [];
      const entrance = evts.find((e) => e.ev.purpose === "entrance");
      const t = entrance !== undefined ? Math.round(entrance.end * frameMs) : 0;
      return Math.min(Math.max(0, t), sceneMsTotal);
    };
    const screenBoundsOf = (node: SceneGraphNode, tMs = 0): import("./geometry").Bounds => {
      const world = nodeWorldBounds(node);
      const cam = cameraAtMs(tMs);
      const z = cam.zoom;
      const cx = boardW / 2;
      const cy = boardH / 2;
      const px = (x: number): number => cx + z * (x - cx + cam.tx);
      const py = (y: number): number => cy + z * (y - cy + cam.ty);
      return {
        x: px(world.x),
        y: py(world.y),
        width: world.width * z,
        height: world.height * z,
      };
    };
    const occupied = [...graph.nodes.values()]
      .filter((n) => {
        const role = entityOf(n.instance.semanticId)?.role;
        return role === "subject" || role === "support";
      })
      .map((n) => screenBoundsOf(n, revealMsOf(n.instance.id)));
    const labelPlacements = placeSceneLabels(
      scene.labels,
      (label) => {
        const target = label.targetId !== undefined ? graph.nodes.get(label.targetId) : undefined;
        const tMs = revealMsOf(label.targetId);
        const bounds = target !== undefined ? screenBoundsOf(target, tMs) : { x: style.safeMarginPx, y: style.safeMarginPx, width: 480, height: 120 };
        const anchorId = label.anchorId;
        let anchorPoint: import("./geometry").Vec2 | undefined;
        if (target !== undefined && anchorId !== undefined) {
          const a = target.asset.anchors.find((n) => n.id === anchorId);
          if (a !== undefined) {
            const b = screenBoundsOf(target, tMs);
            const relX = (a.position[0] - target.asset.viewBox.x) / Math.max(1e-6, target.asset.viewBox.width);
            const relY = (a.position[1] - target.asset.viewBox.y) / Math.max(1e-6, target.asset.viewBox.height);
            anchorPoint = [b.x + relX * b.width, b.y + relY * b.height];
          }
        }
        return { targetBounds: bounds, ...(anchorPoint !== undefined ? { anchorPoint } : {}), occupied };
      },
      { width: boardW, height: boardH },
      style,
    );
    for (const failure of labelPlacements.failures) {
      creativeFindings.push({
        code: failure.code,
        severity: "error",
        sceneId: scene.id,
        entityIds: [],
        frameRange: [sceneStartFrame, sceneStartFrame + scene.durationFrames],
        evidence: failure.message,
        suggestedRepair: "shorten the label, reduce its level size, or move the target inside the safe area",
      });
    }
    // GFX-05B §5 — the TYPO-030 band law: an authored sizePx must fall in
    // one of the published typography bands (the 26px video floor rides
    // the annotation band's lower edge).
    for (const label of scene.labels) {
      if (label.sizePx === undefined) continue;
      const band = bandFor(label.sizePx);
      if (band === null) {
        creativeFindings.push({
          code: "TYPO-030",
          severity: "error",
          sceneId: scene.id,
          entityIds: [label.id],
          frameRange: [sceneStartFrame, sceneStartFrame + scene.durationFrames],
          evidence: `label "${label.id}" requests ${label.sizePx}px — outside every typography band (hero 64–88 · section 48–64 · explanation 36–48 · diagram 30–38 · annotation 26–32)`,
          suggestedRepair: "pick a size inside a band — never shrink text below its readability threshold",
        });
      }
    }
    const captionBar = captionBarFinding(labelPlacements.placements, { width: boardW, height: boardH });
    if (captionBar !== undefined) {
      creativeFindings.push({
        code: captionBar.code,
        severity: "review",
        sceneId: scene.id,
        entityIds: [],
        frameRange: [sceneStartFrame, sceneStartFrame + scene.durationFrames],
        evidence: captionBar.message,
        suggestedRepair: "scatter the labels around their semantic targets (the eight-side placement)",
      });
    }
    for (const placement of labelPlacements.placements) {
      const label = scene.labels.find((l) => l.id === placement.labelId);
      if (label === undefined) continue;
      const sizePx = effectiveLabelSizePx(label, style);
      const idSafe = validGraphicsId(`lb-${label.id}`) ? `lb-${label.id}` : `lb${elements.length}`;
      // GFX-05B §5 — the progressive-disclosure law: a label enters WITH
      // its target's reveal (the same revealMs the camera placement rode) —
      // a future explanation never displays before its visual event.
      const revealMs = revealMsOf(label.targetId);
      elements.push({
        id: idSafe,
        kind: LABEL_KIND[label.level],
        at: { x: Math.round(placement.position[0]), y: Math.round(placement.position[1] + sizePx * 0.9), scale: 1, rotateDeg: 0 },
        text: {
          text: label.text,
          sizePx,
          color: style.typography.labelInk,
          align: "left",
          space: "screen",
        },
        enter: { kind: "fade", durationMs: Math.round(10 * frameMs), delayMs: revealMs, ease: "measured-out" },
      });
      // GFX-05B — the LEADER LINE: an explicit screen-space polyline from
      // the label's nearest edge midpoint to the anchor (emitted only when
      // the placer computed one; short distances need no leader). Screen
      // space keeps it glued to its label under any camera move.
      if (placement.leader !== undefined) {
        // Keep a gap between the label and the stroke, including its round cap.
        const { from, to } = placement.leader;
        const dx = to[0] - from[0], dy = to[1] - from[1];
        const inset = Math.min(0.45, (sizePx * 0.4 + 4) / Math.max(1, Math.hypot(dx, dy)));
        const leaderId = validGraphicsId(`${idSafe}-leader`) ? `${idSafe}-leader` : `${idSafe}L`;
        elements.push({
          id: leaderId,
          kind: "shape",
          at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: {
            kind: "polyline",
            points: [
              { x: Math.round(from[0] + inset * dx), y: Math.round(from[1] + inset * dy) },
              { x: Math.round(placement.leader.to[0]), y: Math.round(placement.leader.to[1]) },
            ],
            stroke: resolveColor(style, "@outline:light:0.3"),
            strokeWidth: 3,
            space: "screen",
          },
          enter: { kind: "fade", durationMs: Math.round(8 * frameMs), delayMs: revealMs, ease: "linear" },
        });
      }
    }

    // 7. Camera + scene assembly
    const sceneMs = Math.round(scene.durationFrames * frameMs);
    scenes.push({
      id: scene.id,
      narration: scene.narrative,
      durationMs: sceneMs,
      background: resolveColor(style, scene.background),
      ...(camPlan.keys.length > 0 ? { camera: camPlan.keys } : {}),
      elements,
    });
    if (camPlan.issues.length > 0) {
      compileIssues.push({ sceneId: scene.id, issues: camPlan.issues.map((i) => ({ code: i.code, message: i.message })) });
    }
    // creative pass per scene (density + empty-region laws)
    creativeFindings.push(...creativePass({
      scene,
      elementCount: elements.length,
      shapeCount,
      board: { width: boardW, height: boardH },
      instanceBounds: [...graph.nodes.values()].map((n) => nodeWorldBounds(n)),
      frameRange: [sceneStartFrame, sceneStartFrame + scene.durationFrames],
    }));

    frameCursor += scene.durationFrames;
  }

  const doc: GraphicsDoc = {
    version: 1,
    title: plan.title,
    width: plan.width,
    height: plan.height,
    fps: plan.fps,
    scenes,
    recipe: "house-baseline",
  };

  const docValidation = validateGraphicsDoc(doc);
  const qa = docValidation.doc !== null ? qaSweep(docValidation.doc, plan.qaAllowPairs, plan.qaAllowPrefixPairs) : { findings: [], framesChecked: 0 };

  return {
    doc: docValidation.doc,
    assetManifest,
    sceneGraphs,
    motionSchedule,
    qualityReport: {
      planIssues,
      compileIssues,
      docErrors: docValidation.errors,
      docWarnings: docValidation.warnings,
      qaFindings: qa.findings.map((f) => ({ code: String(f.code ?? "QA"), severity: String(f.severity ?? "note"), sceneId: typeof f.sceneId === "string" ? f.sceneId : undefined, evidence: String(f.evidence ?? f.message ?? "") })),
      creativeFindings,
      continuityAnchors,
    },
    reproducibility,
  };
}

function qaSweep(
  doc: GraphicsDoc,
  allowPairs?: [string, string][],
  allowPrefixPairs?: [string, string][],
): { findings: { code?: string; severity?: string; sceneId?: string; evidence?: string; message?: string }[]; framesChecked: number } {
  const report = qaReport(doc, {
    ...(allowPairs !== undefined ? { allowOverlapPairs: allowPairs } : {}),
    ...(allowPrefixPairs !== undefined ? { allowPrefixPairs: allowPrefixPairs } : {}),
  });
  return {
    findings: report.findings.map((f) => ({
      code: f.kind,
      severity: f.severity === "fail" ? "error" : "review",
      sceneId: f.sampleSceneId,
      evidence: `${f.kind} at ${f.tMs}ms: ${f.detail}`,
    })),
    framesChecked: report.framesChecked,
  };
}
