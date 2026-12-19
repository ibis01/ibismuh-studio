// WB-02A — the ISOLATED EXPERIMENTAL trace entry point (Agent B — Drawing
// Geometry).
//
// THE SPEC'S OWN SANCTION (§9): "Provide explicit algorithm selection through
// existing reconstruction experiment settings or an ISOLATED BENCHMARK ENTRY
// POINT." This module is that entry point: the production pipeline's stages,
// re-driven with Stage 3 (skeletonization) routed through the canonical
// thinning module (canonical-thinning.ts) when the caller opts in.
//
// trace.ts is BYTE-UNTOUCHED by this milestone — the production default
// (traceRasterToStrokes) is the legacy Stage 3 exactly as main ships it
// (blob ee5bd5d8), and no stored artifact, cache or upload-wall trace moves
// (spec §9, §18.3). The battery pins wrapper-with-legacy ≡
// traceRasterToStrokes BYTE-IDENTICAL, so this port cannot drift from the
// production pipeline without failing a gate.
//
// Stage-1..2, 4..9 orchestration is a line-faithful port of
// trace.ts@ee5bd5d8's traceRasterToStrokes (the only internal constant it
// duplicates is PER_PATH_RESIMPLIFY_STEPS = 6, pinned by the same
// byte-identity law). All stage functions are the PRODUCTION exports — this
// module adds nothing downstream.
//
// PURE module law: no fs, no DB, no network. sharp is the plan's named
// preprocessing dependency (Stage 1 rides trace.ts's own grayscaleResize).

import {
  TRACE_REFINE_DEFAULTS,
  TRACE_VIEWBOX_MAX,
  TraceError,
  binaryMask,
  classifyQuality,
  classifyStructure,
  componentStats,
  emitStrokeSvg,
  followCenterlines,
  grayscaleResize,
  mergeStrokeFragments,
  orderStrokes,
  polylineLength,
  removeIsolatedPixels,
  simplifyPolyline,
  skeletonize,
  smoothStrokeToQuads,
  type TraceOptions,
  type TraceReceipt,
  type TraceResult,
  type TracedStroke,
} from "./trace";
import { WB_TRACED_PATH_BUDGET, WB_TRACED_TOTAL_BUDGET } from "./trace-budget";
import { safeguardSkeleton } from "./skeleton-safeguard";
import {
  THINNING_DEFAULT_MAX_CYCLES,
  canonicalThinning,
} from "./canonical-thinning";

/** The per-path budget's re-simplify guard — duplicated from trace.ts's
 *  internal constant (the byte-identity pin holds this port honest). */
const PER_PATH_RESIMPLIFY_STEPS = 6;

// --- the self-crossing guard, ported verbatim from trace.ts@ee5bd5d8 (the
// stage-5 helpers are module-internal there; the byte-identity pin holds
// this port honest) ---------------------------------------------------------

const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function segsProperCross(p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }, p4: { x: number; y: number }): boolean {
  const l1 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const l2 = Math.hypot(p4.x - p3.x, p4.y - p3.y);
  const eps = 1e-9 * Math.max(1e-12, l1 * l2);
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  return (
    ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
    ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))
  );
}

function firstSelfCross(pts: { x: number; y: number }[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = i + 2; j < pts.length - 1; j++) {
      if (i === 0 && j === pts.length - 2) continue; // wrap-adjacent on an implicit loop
      if (segsProperCross(pts[i], pts[i + 1], pts[j], pts[j + 1])) return true;
    }
  }
  return false;
}

/** Experimental thinning selection. Absent / "legacy" = the legacy Stage 3
 *  (production behavior, byte-identical to traceRasterToStrokes);
 *  "zhang-suen" | "guo-hall" = the canonical thinning module. */
export type ExperimentalThinningAlgorithm = "legacy" | "zhang-suen" | "guo-hall";

export interface ExperimentalTraceOptions extends TraceOptions {
  /** WB-02A Stage-3 selection. Absent/"legacy" keeps the production
   *  skeletonizer; a canonical algorithm opts THIS CALL ONLY into the
   *  experimental route. */
  thinningAlgorithm?: ExperimentalThinningAlgorithm;
}

/** The receipt gains the thinning evidence block ONLY when a canonical
 *  algorithm ran (JSON.stringify omits it entirely otherwise, so a legacy
 *  experimental receipt is byte-identical to the production receipt minus
 *  the intentionally non-deterministic `ms` field). */
export interface ExperimentalTraceReceipt extends TraceReceipt {
  thinning?: {
    algorithm: Exclude<ExperimentalThinningAlgorithm, "legacy">;
    cycles: number;
    converged: boolean;
    terminationReason: "converged" | "cycle-limit";
    inputForegroundPixels: number;
    outputForegroundPixels: number;
    deletedPixels: number;
  };
}

export interface ExperimentalTraceResult extends Omit<TraceResult, "receipt"> {
  receipt: ExperimentalTraceReceipt;
}

export async function traceRasterToStrokesExperimental(
  bytes: Buffer,
  opts: ExperimentalTraceOptions = {}
): Promise<ExperimentalTraceResult> {
  const maxWorkingSize = opts.maxWorkingSize ?? 1024;
  const thresholdOpt = opts.threshold ?? "otsu";
  const epsilon = opts.simplifyEpsilon ?? 1.2;
  const minStrokeLenPx = opts.minStrokeLenPx ?? 6;
  const maxStrokes = opts.maxStrokes ?? 400;
  const refine = opts.refine ?? false;

  const ms = { decode: 0, normalize: 0, threshold: 0, skeleton: 0, trace: 0, simplify: 0, emit: 0 };
  let t0 = Date.now();
  const img = await grayscaleResize(bytes, maxWorkingSize);
  ms.decode = Date.now() - t0;

  t0 = Date.now();
  const { mask: rawMask, inkRatio, thresholdUsed } = binaryMask(img.gray, img.w, img.h, thresholdOpt);
  const mask = removeIsolatedPixels(rawMask, img.w, img.h);
  const stats = componentStats(mask, img.w, img.h);
  const components = stats.count;
  const preQuality = classifyQuality(inkRatio, components, stats.tinyFrac);
  ms.threshold = Date.now() - t0;

  t0 = Date.now();
  // Stage 3 — the WB-02A experimental route. Absent or "legacy" = the
  // production skeletonizer (byte-identical to traceRasterToStrokes); a
  // canonical selection routes through canonical-thinning.ts and carries the
  // receipt.thinning evidence block with explicit convergence (spec §4.5 —
  // a cycle-limit stop is never silently certified).
  let skel: Uint8Array;
  let iterations: number;
  let thinningMeta: ExperimentalTraceReceipt["thinning"];
  let safeguardRethinned = 0;
  const thinningSelection = opts.thinningAlgorithm ?? "legacy";
  if (thinningSelection === "legacy") {
    // The legacy route rides the SAME Stage 3.5 safeguard as production
    // traceRasterToStrokes — the wb02a byte-identity pins hold wrapper-with-
    // legacy ≡ traceRasterToStrokes, so the safeguard (an in-place Stage 3.5
    // between skeletonize and followCenterlines) must ride both call sites.
    const legacy = skeletonize(mask, img.w, img.h);
    const guarded = safeguardSkeleton(mask, legacy.skel, img.w, img.h);
    skel = guarded.skel;
    iterations = legacy.iterations;
    safeguardRethinned = guarded.rethinned;
  } else {
    const canonical = canonicalThinning(mask, img.w, img.h, {
      algorithm: thinningSelection,
      maxCycles: THINNING_DEFAULT_MAX_CYCLES,
      borderPolicy: "zero-pad",
    });
    skel = canonical.skeleton;
    iterations = canonical.cycles;
    thinningMeta = {
      algorithm: thinningSelection,
      cycles: canonical.cycles,
      converged: canonical.converged,
      terminationReason: canonical.terminationReason,
      inputForegroundPixels: canonical.inputForegroundPixels,
      outputForegroundPixels: canonical.outputForegroundPixels,
      deletedPixels: canonical.deletedPixels,
    };
  }
  ms.skeleton = Date.now() - t0;

  t0 = Date.now();
  const { strokes: rawStrokes, junctions } = followCenterlines(skel, img.w, img.h);
  ms.trace = Date.now() - t0;

  t0 = Date.now();
  let resimplifiedSelfCross = 0;
  const simplified = rawStrokes.map((st) => {
    let eps = epsilon;
    let pts = simplifyPolyline(st.points, eps);
    if (firstSelfCross(pts)) {
      resimplifiedSelfCross++;
      for (let k = 0; k < PER_PATH_RESIMPLIFY_STEPS; k++) {
        eps = eps / 2;
        pts = simplifyPolyline(st.points, eps);
        if (!firstSelfCross(pts)) return pts;
      }
      return st.points;
    }
    return pts;
  });

  let mergedSegments = 0;
  let refinedStrokes = simplified;
  if (refine) {
    const m = mergeStrokeFragments(
      simplified.map((pts) => ({ points: pts })),
      TRACE_REFINE_DEFAULTS
    );
    refinedStrokes = m.strokes.map((st) => st.points);
    mergedSegments = m.merged;
  }

  const withLen = refinedStrokes
    .map((pts) => ({ pts, len: polylineLength(pts) }))
    .filter((s) => s.len >= minStrokeLenPx && s.pts.length >= 2);
  const droppedShortStrokes = refinedStrokes.length - withLen.length;
  const quality = classifyStructure(withLen.length, components) ?? preQuality;
  let droppedForCap = 0;
  const capped = [...withLen].sort((a, b) => a.len - b.len).slice(Math.max(0, withLen.length - maxStrokes));
  droppedForCap = withLen.length - capped.length;
  ms.simplify = Date.now() - t0;

  t0 = Date.now();
  const s = Math.min(1, TRACE_VIEWBOX_MAX / Math.max(img.w, img.h));
  const viewBox = { w: Math.max(16, Math.round(img.w * s)), h: Math.max(16, Math.round(img.h * s)) };
  const scaled: TracedStroke[] = capped.map((st) => ({ points: st.pts.map((p) => ({ x: p.x * s, y: p.y * s })) }));

  const perPath = scaled.map((st) => {
    let pts = st.points;
    let eps = Math.max(epsilon * s, 0.5);
    let guard = 0;
    while (pts.length - 1 > WB_TRACED_PATH_BUDGET && guard < PER_PATH_RESIMPLIFY_STEPS) {
      eps = eps * 1.6;
      pts = simplifyPolyline(pts, eps);
      guard++;
    }
    return { points: pts, len: polylineLength(pts), quad: undefined as TracedStroke["quad"] };
  });

  let smoothedStrokes = 0;
  let curveCommands = 0;
  if (refine) {
    const fitBudget = Math.max(epsilon * s, 0.5);
    for (const st of perPath) {
      const sm = smoothStrokeToQuads(st.points, fitBudget, TRACE_REFINE_DEFAULTS);
      if (sm.quad) {
        st.points = sm.points;
        st.quad = sm.quad;
        smoothedStrokes++;
      }
    }
    curveCommands = perPath.reduce(
      (a, st) => a + (st.quad ? st.quad.filter((q) => q).length : 0),
      0
    );
  }

  const totalCommands = () => perPath.reduce((a, st) => a + Math.max(1, st.points.length - 1), 0);
  let droppedOverBudget = 0;
  const byLen = [...perPath].sort((a, b) => a.len - b.len);
  let over = totalCommands();
  const keptSet = new Set(perPath);
  while (over > WB_TRACED_TOTAL_BUDGET && keptSet.size > 1) {
    const shortest = byLen.find((st) => keptSet.has(st));
    if (!shortest) break;
    keptSet.delete(shortest);
    droppedOverBudget++;
    over = totalCommands();
  }
  const kept = [...keptSet];

  const ordered = orderStrokes(
    kept.map((st) => ({ points: st.points, quad: st.quad })),
    viewBox.h
  );
  const { svgFragment, commands } = emitStrokeSvg(ordered);
  ms.emit = Date.now() - t0;

  const receipt: ExperimentalTraceReceipt = {
    sourceFormat: img.format,
    sourceBytes: bytes.length,
    sourceSize: { w: img.sourceW, h: img.sourceH },
    workingSize: { w: img.w, h: img.h },
    thresholdMode: thresholdOpt === "otsu" ? "otsu" : "fixed",
    thresholdUsed,
    inkRatio,
    components,
    quality,
    junctions,
    skeletonIterations: iterations,
    safeguardRethinned,
    strokesRaw: rawStrokes.length,
    strokesKept: ordered.length,
    droppedShortStrokes,
    droppedForCap,
    droppedOverBudget,
    resimplifiedSelfCross,
    refined: refine,
    mergedSegments,
    smoothedStrokes,
    curveCommands,
    thinning: thinningMeta,
    commands,
    viewBox,
    ms,
  };
  if (ordered.length === 0) {
    throw new TraceError(
      `the trace produced 0 strokes (ink ${Math.round(inkRatio * 10000) / 100}%, ${components} components, classified "${quality}") — the image may be a solid photo or a blank canvas without line art; try a higher-contrast line-art source`
    );
  }
  return { svgFragment, viewBox, strokes: ordered.length, commands, workingSize: { w: img.w, h: img.h }, receipt };
}
