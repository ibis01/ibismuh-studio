/** M2 opt-in measurement of the production SVG AFTER APPLY_FRAME_FN.
 * No second compositor: clone the applied DOM for alpha masks, preserving
 * transforms, clipping, opacity and paint. Never mutate the rendered board.
 * Extent = max(width,height) of the transformed painted silhouette / minDim.
 * Full extent is measured before viewport clipping; visible extent separately.
 */
import type { Page } from "playwright";
import type { FrameState } from "./timing";

export interface HandFrameMeasurement {
  sceneId: string;
  frame: number;
  tMs: number;
  drawing: boolean;
  status: "measured" | "unmeasured";
  reason?: string;
  handVisible: boolean;
  fullExtentRatio: number;
  visibleExtentRatio: number;
  visibleHandPixels: number;
  completedInkPixels: number;
  overlapPixels: number;
  overlapRatio: number;
  tipErrorPx: number;
}

/** Runs in Chromium, alongside the real frame, without touching its DOM.
 * Photo art is closed M/L/Z polygon paint. Unsupported geometry is explicitly
 * unmeasured instead of treating control points or a rotated bbox as paint.
 */
export async function measureHandFrame(page: Page, frame: FrameState, sceneId: string, index: number, drawing: boolean): Promise<HandFrameMeasurement> {
  const identity = { sceneId, frame: index, tMs: frame.tMs, drawing };
  try {
    const measured = await page.evaluate(async (input) => {
      const board = document.getElementById("board") as unknown as SVGSVGElement;
      const hand = document.getElementById("hand") as unknown as SVGGElement;
      if (!board || !hand) throw new Error("production board/hand missing");
      const width = board.width.baseVal.value, height = board.height.baseVal.value;
      const minDim = Math.min(width, height);
      const rootMatrix = board.getScreenCTM();
      if (!rootMatrix || minDim <= 0) throw new Error("invalid viewport");
      const rootInverse = rootMatrix.inverse();
      const visible = (el: Element): boolean => {
        for (let n: Element | null = el; n && n !== board; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
        }
        return true;
      };
      const handVisible = visible(hand);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      if (handVisible) {
        const paths = [...hand.querySelectorAll("path")].filter(visible);
        if (!paths.length) throw new Error("visible hand has no polygon paint");
        for (const p of paths) {
          const d = p.getAttribute("d") ?? "";
          if (/[a-z]/i.test(d.replace(/[MLZ]/g, "")) || getComputedStyle(p).stroke !== "none") {
            throw new Error("hand measurement supports filled M/L/Z photo polygons only");
          }
          const matrix = p.getScreenCTM();
          if (!matrix) throw new Error("hand transform missing");
          const tx = rootInverse.multiply(matrix);
          const numbers = d.match(/-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
          if (!numbers.length || numbers.length % 2) throw new Error("invalid polygon coordinates");
          for (let i = 0; i < numbers.length; i += 2) {
            const pt = new DOMPoint(numbers[i], numbers[i + 1]).matrixTransform(tx);
            minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
            minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
          }
        }
      }
      const completed = new Set<string>();
      // Resolve the renderer's own key registries, never guess element IDs.
      const registry = window as unknown as { __wbDraw: Map<string, string>; __wbText: Map<string, string> };
      for (const [key, progress] of input.draws) if (progress >= 1) {
        const id = registry.__wbDraw.get(key); if (id) completed.add(id);
      }
      for (const [key, progress] of input.texts) if (progress >= 1) {
        const id = registry.__wbText.get(key); if (id) completed.add(id);
      }
      for (const key of input.carriedKeys) {
        document.getElementById(`g-${key}`)?.querySelectorAll("path,text").forEach(p => completed.add(p.id));
      }
      const mask = async (kind: "hand" | "ink"): Promise<Uint8ClampedArray> => {
        const clone = board.cloneNode(true) as SVGSVGElement;
        const camera = clone.querySelector("#camera");
        if (!camera) throw new Error("camera missing");
        for (const child of [...camera.children]) {
          const keep = kind === "hand" ? child.id === "hand" : child.id.startsWith("g-");
          if (!keep) child.remove();
        }
        if (kind === "ink") {
          // Only completed scheduled paths/text and already-completed carried
          // ink count. Paper, active/future strokes and hand shadows do not.
          for (const p of [...clone.querySelectorAll("[data-managed]")]) {
            if (!completed.has(p.id)) p.remove();
          }
          // Bare shapes unsupported by the progressive-stroke wall are not ink.
          for (const p of [...camera.querySelectorAll("rect,circle,ellipse,polygon,polyline,line,image")]) {
            if (!p.closest("defs,clipPath,mask")) p.remove();
          }
          for (const p of [...clone.querySelectorAll("text")]) {
            const original = document.getElementById(p.id);
            if (original) p.style.font = getComputedStyle(original).font;
          }
        }
        const xml = new XMLSerializer().serializeToString(clone);
        const img = new Image();
        const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
        try {
          await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error("mask decode failed")); img.src = url; });
          const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) throw new Error("canvas unavailable");
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, width, height).data;
        } finally { URL.revokeObjectURL(url); }
      };
      const [handMask, inkMask] = await Promise.all([mask("hand"), mask("ink")]);
      let visibleHandPixels = 0, completedInkPixels = 0, overlapPixels = 0;
      let vx0 = width, vy0 = height, vx1 = -1, vy1 = -1;
      // Alpha >=128 removes antialias fringe; color/luminance does not decide
      // paint, so white hand highlights and colored ink are counted correctly.
      for (let i = 3, pixel = 0; i < handMask.length; i += 4, pixel++) {
        const h = handMask[i] >= 128, ink = inkMask[i] >= 128;
        if (ink) completedInkPixels++;
        if (h) {
          visibleHandPixels++;
          const x = pixel % width, y = Math.floor(pixel / width);
          vx0 = Math.min(vx0, x); vx1 = Math.max(vx1, x); vy0 = Math.min(vy0, y); vy1 = Math.max(vy1, y);
          if (ink) overlapPixels++;
        }
      }
      const handMatrix = hand.getScreenCTM(), cameraMatrix = document.getElementById("camera") as unknown as SVGGElement;
      const cm = cameraMatrix.getScreenCTM();
      if (!handMatrix || !cm) throw new Error("tip transform missing");
      const tip = new DOMPoint(0, 0).matrixTransform(rootInverse.multiply(handMatrix));
      const expected = new DOMPoint(input.tip.x, input.tip.y).matrixTransform(rootInverse.multiply(cm));
      return {
        handVisible, fullExtentRatio: handVisible ? Math.max(maxX - minX, maxY - minY) / minDim : 0,
        visibleExtentRatio: visibleHandPixels ? Math.max(vx1 - vx0 + 1, vy1 - vy0 + 1) / minDim : 0,
        visibleHandPixels, completedInkPixels, overlapPixels,
        overlapRatio: completedInkPixels ? overlapPixels / completedInkPixels : 0,
        tipErrorPx: handVisible ? Math.hypot(tip.x - expected.x, tip.y - expected.y) : 0,
      };
    }, { draws: [...frame.draws], texts: [...frame.texts], carriedKeys: [...(frame.carried?.placements.keys() ?? [])], tip: frame.hand });
    return { ...identity, status: "measured", ...measured };
  } catch (e) {
    return { ...identity, status: "unmeasured", reason: String(e), handVisible: frame.hand.visible, fullExtentRatio: 0, visibleExtentRatio: 0, visibleHandPixels: 0, completedInkPixels: 0, overlapPixels: 0, overlapRatio: 0, tipErrorPx: 0 };
  }
}

export function summarizeHandMeasurements(samples: HandFrameMeasurement[]) {
  const drawing = samples.filter(s => s.drawing && s.handVisible && s.status === "measured");
  const overlapPixels = drawing.reduce((n, s) => n + s.overlapPixels, 0);
  const inkPixels = drawing.reduce((n, s) => n + s.completedInkPixels, 0);
  return {
    frames: samples.length, drawingFrames: drawing.length,
    unmeasured: samples.filter(s => s.status === "unmeasured").length,
    maxFullExtentRatio: Math.max(0, ...drawing.map(s => s.fullExtentRatio)),
    maxVisibleExtentRatio: Math.max(0, ...drawing.map(s => s.visibleExtentRatio)),
    maxTipErrorPx: Math.max(0, ...drawing.map(s => s.tipErrorPx)),
    overlapPixels, completedInkPixels: inkPixels,
    overlapRatio: inkPixels ? overlapPixels / inkPixels : null,
    peakOverlapRatio: Math.max(0, ...drawing.map(s => s.overlapRatio)),
  };
}

/** Feed the EXISTING runQcReport contract. Baseline/candidate must have the
 * same frame identities and completed ink, otherwise comparison is unmeasured.
 * Tolerance elsewhere is 0.1 percentage point aggregate, 1 point peak.
 */
export function handQcScan(samples: HandFrameMeasurement[], baseline?: HandFrameMeasurement[], minimumReduction = 0) {
  type Scan = { status: "pass" | "fail" | "unmeasured"; value: string; detail: string };
  const s = summarizeHandMeasurements(samples);
  const complete = samples.length > 0 && s.unmeasured === 0 && s.drawingFrames > 0;
  const footprint: Scan = {
    status: !complete ? "unmeasured" : s.maxFullExtentRatio <= 0.22 ? "pass" : "fail",
    value: `${(s.maxFullExtentRatio * 100).toFixed(2)}% full; ${(s.maxVisibleExtentRatio * 100).toFixed(2)}% visible`,
    detail: `${s.frames} frames; ${s.drawingFrames} drawing; ${s.unmeasured} unmeasured; max(width,height)/min(frame dimensions), unclipped; alpha threshold 128 for visible mask`,
  };
  const occlusion: Scan = { status: "unmeasured", value: "paired baseline absent or incomplete", detail: "no zero-overlap or compliance claim without matching measured evidence" };
  if (baseline && complete && baseline.length === samples.length && !baseline.some(s => s.status !== "measured")) {
    const matched = samples.every((f, i) => {
      const b = baseline[i];
      return f.sceneId === b.sceneId && f.frame === b.frame && f.tMs === b.tMs && f.drawing === b.drawing && f.completedInkPixels === b.completedInkPixels;
    });
    const b = summarizeHandMeasurements(baseline);
    if (matched && s.overlapRatio !== null && b.overlapRatio !== null && b.drawingFrames === s.drawingFrames) {
      const reduction = b.overlapPixels > 0 ? 1 - s.overlapPixels / b.overlapPixels : null;
      const pass = minimumReduction > 0
        ? reduction !== null && reduction >= minimumReduction && s.peakOverlapRatio <= b.peakOverlapRatio + 0.01
        : s.overlapRatio <= b.overlapRatio + 0.001 && s.peakOverlapRatio <= b.peakOverlapRatio + 0.01;
      occlusion.status = minimumReduction > 0 && reduction === null ? "unmeasured" : pass ? "pass" : "fail";
      occlusion.value = `${(s.overlapRatio * 100).toFixed(3)}% ink overlap; reduction ${reduction === null ? "undefined (baseline zero)" : (reduction * 100).toFixed(2) + "%"}`;
      occlusion.detail = `sum of overlapping alpha pixels across matched drawing frames / sum of completed-ink pixels; target reduction ${minimumReduction * 100}%; peak ${(s.peakOverlapRatio * 100).toFixed(2)}%; unmatched/failed frames never pass`;
    }
  }
  return { footprint, occlusion };
}
