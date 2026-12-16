// WB-03A — REGISTERED-INK COVERAGE CERTIFICATION (spec §9).
//
// Before an asset is accepted, this module measures the reachable original
// ink and reports — per semantic object and in total:
//
//   * total original ink pixels (the artwork's strong-linework alpha);
//   * reachable ink pixels (ink inside the object's FULL reveal);
//   * essential ink coverage (the ≥ 99% gate) and per-object coverage
//     (the ≥ 95% gate);
//   * unreachable ink regions (connected components over the uncovered
//     ink grid, with bounding boxes);
//   * cross-object leakage — the pixels of FOREIGN ink each object's
//     full reveal touches, split by whether the object-isolated compose
//     would actually SHOW them (inside the object's authorized capsule)
//     or clip them away;
//   * the maximum reveal radius and the registration error.
//
// THE TWO ARMS, measured honestly:
//   - the SHARED arm (B) shows every pixel of R_i — its cross-object
//     reach is the genuine leak the comparison demonstrates;
//   - the OBJECT arm (C) shows R_i ∩ O_i only — its shown cross-object
//     reveal must be ZERO (structurally: the capsule excludes foreign ink
//     the fixture's margin law keeps at ≥ 13 centerline units, while the
//     capsule pad is 3).
//
// The metric math here is PURE — it consumes rasterized planes. The
// Chromium probe below rasterizes THE SAME geometry the compose renders
// (stroked capsules and stroked guides at the same widths), so the
// receipt and the renderer agree by construction. The pixel planes ride
// canvas rasterization in real Chromium — deterministic for a build, and
// the certification is a gate, not a spec constant.
//
// Fail-closed: any threshold miss marks the asset UNCERTIFIED with a
// typed failure list. The renderer refuses uncertified assets when the
// caller asks for certification (the benchmark does; no silent fallback,
// and NEVER a reveal-everything shortcut to hide inadequate coverage).

import { launchRenderBrowser } from "../render-kernel/chromium";
import { pathSegments } from "../render-kernel/svg";
import type { RegisteredInkAsset } from "./registered-ink";

// ---------- the acceptance thresholds (spec §9, proposed project law) ----------

export const WB_REGISTERED_INK_THRESHOLDS = {
  /** Essential objects: reachable original ink ≥ 99%. */
  essentialCoverage: 0.99,
  /** Every certified (non-essential) object: ≥ 95%. */
  objectCoverage: 0.95,
  /** The object-isolated compose shows ZERO foreign ink. */
  shownCrossObjectReveal: 0,
  /** Total unreachable original ink ≤ 1% (the residue the guides cannot
   *  reach stays hidden forever — reported, never silently revealed). */
  unreachableInkRatio: 0.01,
} as const;

// ---------- the raster planes (produced by the probe) ----------

export interface RegisteredInkPlanes {
  width: number;
  height: number;
  /** 1 = original ink (alpha ≥ 140 AND luma ≤ 200), 0 = paper/wash. */
  ink: Uint8Array;
  /** Per object: 1 = inside the authorized capsule (stroked at 2·maskPad). */
  objectMasks: Map<string, Uint8Array>;
  /** Per object: 1 = inside the FULL disk-union reveal (every guide of the
   *  object stroked at 2·revealRadius, round caps/joins). */
  fullReveals: Map<string, Uint8Array>;
}

export interface CoverageObjectRow {
  objectId: string;
  essential: boolean;
  inkPixels: number;
  reachablePixels: number;
  coverage: number;
  /** Foreign-ink pixels the object's full reveal touches (the SHARED arm
   *  shows all of them). */
  crossObjectReach: number;
  /** Of those, the pixels INSIDE the object's capsule — what the
   *  OBJECT-isolated compose would actually show (must be 0). */
  shownCrossObjectReveal: number;
  /** Ink pixels inside the reveal but outside the authorization (clipped
   *  away in C — reported for transparency). */
  outsideAuthorization: number;
  /** Unreachable OWN ink: pixels + component count + the largest boxes. */
  unreachablePixels: number;
  unreachableRegions: Array<{ x0: number; y0: number; x1: number; y1: number; pixels: number }>;
}

export interface CoverageReceipt {
  thresholds: typeof WB_REGISTERED_INK_THRESHOLDS;
  width: number;
  height: number;
  scale: number;
  totalInkPixels: number;
  totalReachablePixels: number;
  essentialCoverage: number;
  objectCoverageMin: number;
  totalUnreachablePixels: number;
  unreachableInkRatio: number;
  maxRevealRadius: number;
  registrationError: number;
  objects: CoverageObjectRow[];
}

export interface RegisteredInkCertification {
  ok: boolean;
  receipt: CoverageReceipt;
  failures: string[];
}

// ---------- the pure metric math ----------

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Extract the ink plane from a rendered artwork RGBA buffer (the probe's
 *  first step). Ink = strong linework: alpha ≥ 140 (the washes ride ≤ 0.5
 *  opacity ⇒ alpha ≤ 128) AND luma ≤ 200 (the dark line color). */
export function inkPlaneFromRgba(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8Array {
  const plane = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const a = rgba[i * 4 + 3];
    if (a < 140) continue;
    const l = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    if (l > 200) continue;
    plane[i] = 1;
  }
  return plane;
}

function planeFromShapeData(): Uint8Array {
  return new Uint8Array(0); // rasterization lives in the Chromium probe
}
void planeFromShapeData;

/** Connected-component labeling over the uncovered-ink grid (4-neighbour
 *  BFS) → count + bounding boxes + sizes, largest first. */
function uncoveredRegions(
  ink: Uint8Array,
  covered: Uint8Array,
  width: number,
  height: number,
  maxRegions = 8
): Array<{ x0: number; y0: number; x1: number; y1: number; pixels: number }> {
  const seen = new Uint8Array(width * height);
  const regions: Array<{ x0: number; y0: number; x1: number; y1: number; pixels: number }> = [];
  const stack: number[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || covered[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let x0 = width, y0 = height, x1 = 0, y1 = 0, pixels = 0;
    while (stack.length > 0) {
      const p = stack.pop() as number;
      const x = p % width;
      const y = (p / width) | 0;
      pixels += 1;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && ink[p - 1] && !covered[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (x < width - 1 && ink[p + 1] && !covered[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (y > 0 && ink[p - width] && !covered[p - width] && !seen[p - width]) { seen[p - width] = 1; stack.push(p - width); }
      if (y < height - 1 && ink[p + width] && !covered[p + width] && !seen[p + width]) { seen[p + width] = 1; stack.push(p + width); }
    }
    regions.push({ x0, y0, x1, y1, pixels });
  }
  regions.sort((a, b) => b.pixels - a.pixels);
  return regions.slice(0, maxRegions);
}

/**
 * THE COVERAGE METRICS over rasterized planes (pure). `registrationError`
 * rides in as the probe's MEASURED deviation of the rasterized artwork's
 * dimensions from the declared source rectangle — |Δw| + |Δh| pixels,
 * 0 = exact registration (Issue #121 F-4a: the real measurement, not the
 * binary mismatch flag the probe used to reduce it to).
 */
export function certifyCoverage(
  ri: RegisteredInkAsset,
  planes: RegisteredInkPlanes,
  registrationError: number
): RegisteredInkCertification {
  const { width, height, ink, objectMasks, fullReveals } = planes;
  const T = WB_REGISTERED_INK_THRESHOLDS;
  const failures: string[] = [];

  // First-match ink attribution: an ink pixel belongs to the FIRST object
  // (authored order) whose capsule contains it.
  const owner = new Int16Array(width * height).fill(-1);
  for (let oi = 0; oi < ri.objects.length; oi++) {
    const m = objectMasks.get(ri.objects[oi].id);
    if (!m) continue;
    for (let p = 0; p < ink.length; p++) {
      if (ink[p] && owner[p] === -1 && m[p]) owner[p] = oi;
    }
  }

  // The GLOBAL reachable set: ink inside ANY object's full reveal.
  const reachableAny = new Uint8Array(ink.length);
  for (const rev of fullReveals.values()) {
    for (let p = 0; p < ink.length; p++) {
      if (ink[p] && rev[p]) reachableAny[p] = 1;
    }
  }
  let globalInk = 0;
  let globalReachable = 0;
  for (let p = 0; p < ink.length; p++) {
    if (ink[p]) {
      globalInk += 1;
      if (reachableAny[p]) globalReachable += 1;
    }
  }

  const rows: CoverageObjectRow[] = [];
  let essentialSum = 0;
  let essentialCount = 0;
  let coverageMin = 1;
  for (let oi = 0; oi < ri.objects.length; oi++) {
    const o = ri.objects[oi];
    const own = objectMasks.get(o.id);
    const rev = fullReveals.get(o.id);
    let inkPixels = 0, reachable = 0, cross = 0, shown = 0, outsideAuth = 0;
    for (let p = 0; p < ink.length; p++) {
      if (!ink[p]) continue;
      const revealed = rev?.[p] === 1;
      const authorized = own?.[p] === 1;
      if (owner[p] === oi) {
        inkPixels += 1;
        if (revealed) reachable += 1;
      } else if (owner[p] !== -1 && revealed) {
        cross += 1; // foreign ink the object's guides touch (B shows it)
        if (authorized) shown += 1; // what the C compose would actually SHOW
      }
      if (revealed && !authorized) outsideAuth += 1; // reached but clipped away in C
    }
    const coverage = inkPixels > 0 ? reachable / inkPixels : 1;
    const regions = uncoveredRegions(ink, rev ?? new Uint8Array(ink.length), width, height);
    const unreachable = inkPixels - reachable;
    rows.push({
      objectId: o.id,
      essential: o.essential,
      inkPixels,
      reachablePixels: reachable,
      coverage,
      crossObjectReach: cross,
      shownCrossObjectReveal: shown,
      outsideAuthorization: outsideAuth,
      unreachablePixels: unreachable,
      unreachableRegions: regions,
    });
    if (o.essential) {
      essentialSum += coverage;
      essentialCount += 1;
      if (coverage < T.essentialCoverage) {
        failures.push(`object "${o.id}" (essential) coverage ${(coverage * 100).toFixed(2)}% < ${(T.essentialCoverage * 100).toFixed(0)}%`);
      }
    } else if (coverage < T.objectCoverage) {
      failures.push(`object "${o.id}" coverage ${(coverage * 100).toFixed(2)}% < ${(T.objectCoverage * 100).toFixed(0)}%`);
    }
    if (coverage < coverageMin) coverageMin = coverage;
    if (shown > T.shownCrossObjectReveal) {
      failures.push(`object "${o.id}" SHOWS ${shown} foreign-ink pixels inside its authorization — cross-object leakage`);
    }
  }

  const totalUnreachable = globalInk - globalReachable;
  const unreachableRatio = globalInk > 0 ? totalUnreachable / globalInk : 0;
  if (unreachableRatio > T.unreachableInkRatio) {
    failures.push(`unreachable ink ${(unreachableRatio * 100).toFixed(2)}% > ${(T.unreachableInkRatio * 100).toFixed(0)}%`);
  }
  const essentialCoverage = essentialCount > 0 ? essentialSum / essentialCount : 1;
  const maxRevealRadius = Math.max(...ri.objects.flatMap((o) => o.guides.map((g) => g.revealRadius)));
  if (registrationError > 0) {
    failures.push(`coordinate registration error ${registrationError}px — the source does not register on the artwork`);
  }

  return {
    ok: failures.length === 0,
    receipt: {
      thresholds: T,
      width,
      height,
      scale: planes.width / ri.source.width,
      totalInkPixels: globalInk,
      totalReachablePixels: globalReachable,
      essentialCoverage,
      objectCoverageMin: coverageMin,
      totalUnreachablePixels: totalUnreachable,
      unreachableInkRatio: unreachableRatio,
      maxRevealRadius,
      registrationError,
      objects: rows,
    },
    failures,
  };
}

// ---------- the Chromium probe ----------

export interface ProbeOptions {
  /** Certification raster scale (1 = source pixels; the default). */
  scale?: number;
  /** Maximum ink pixels sampled per plane pass (guard; default full). */
}

const PROBE_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}</style></head><body><canvas id="c"></canvas><script>
window.__probeReady = true;
</script></body></html>`;

interface ProbeRequest {
  artworkDataUri: string;
  sourceW: number;
  sourceH: number;
  scale: number;
  inkThresholdAlpha: number;
  inkThresholdLuma: number;
  maskShapesByObject: Array<{ id: string; shapes: string[]; pads: number[] }>;
  fallbackPad: number;
  guidePathsByObject: Array<{ id: string; guides: string[]; radii: number[] }>;
  fallbackRadius: number;
}

interface ProbeResult {
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  /** Issue #121 F-4a — the MEASURED px deviation of the rasterized
   *  artwork's natural dimensions from the declared source rectangle
   *  (|Δw| + |Δh|; 0 = exact registration). The probe computed this
   *  number all along and discarded it with `void registrationError;` —
   *  the receipt then reported a binary 1/0 flag under a
   *  "measured px deviation" docstring. Now it travels. */
  registrationErrorPx: number;
  /** Binary planes, base64 — 1 byte per pixel (0/1). Compact over CDP. */
  inkB64: string;
  objectMasks: Array<{ id: string; b64: string }>;
  fullReveals: Array<{ id: string; b64: string }>;
}

/**
 * THE PROBE — rasterizes the artwork and the SAME stroked capsule/reveal
 * geometry the compose renders, in real Chromium canvases, and returns the
 * binary planes. Deterministic for a Chromium build (a gate, not a spec
 * constant); runs its own browser (the kernel's launch law).
 */
export async function probeRegisteredInkPlanes(
  ri: RegisteredInkAsset,
  artworkSvg: string,
  opts: ProbeOptions = {}
): Promise<{ planes: RegisteredInkPlanes; registrationError: number }> {
  const scale = opts.scale ?? 1;
  const W = Math.round(ri.source.width * scale);
  const H = Math.round(ri.source.height * scale);
  const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ri.source.width} ${ri.source.height}" width="${ri.source.width}" height="${ri.source.height}">${artworkSvg}</svg>`;
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoc)}`;
  const request: ProbeRequest = {
    artworkDataUri: dataUri,
    sourceW: ri.source.width,
    sourceH: ri.source.height,
    scale,
    inkThresholdAlpha: 140,
    inkThresholdLuma: 200,
    maskShapesByObject: ri.objects.map((o) => {
      const m = ri.sourceMasks.find((mm) => mm.id === o.sourceMaskId);
      return {
        id: o.id,
        shapes: m?.shapes ?? [],
        pads: (m?.shapes ?? []).map((_, i) => m?.shapePads?.[i] ?? ri.maskPad),
      };
    }),
    guidePathsByObject: ri.objects.map((o) => ({
      id: o.id,
      guides: o.guides.map((g) => g.pathData),
      radii: o.guides.map((g) => g.revealRadius),
    })),
    fallbackPad: ri.maskPad,
    fallbackRadius: 9,
  };
  const { browser } = await launchRenderBrowser("registered-ink-certify");
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(PROBE_HTML, { waitUntil: "load" });
    // NOTE: this callback is serialized into the browser — it must contain
    // NO name-inferred helpers or function declarations (the tsx/esbuild
    // keepNames transform injects a __name() call that does not exist in
    // the page). Inline code and property-assigned lambdas only. Planes
    // return as base64 strings — number arrays of this size destabilize
    // the CDP serialization.
    const result = await page.evaluate(async (req: ProbeRequest): Promise<ProbeResult> => {
      const W = Math.round(req.sourceW * req.scale);
      const H = Math.round(req.sourceH * req.scale);
      const img = new Image();
      await new Promise<void>(function (resolve, reject) {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("probe: the artwork image failed to load"));
        img.src = req.artworkDataUri;
      });
      const registrationError = Math.abs(img.naturalWidth - req.sourceW) + Math.abs(img.naturalHeight - req.sourceH);
      // Issue #121 F-4a — the deviation is MEASURED here and reported
      // through ProbeResult.registrationErrorPx (the `void` discard that
      // reduced the measurement to a binary flag is gone).
      const artC = document.createElement("canvas");
      artC.width = W;
      artC.height = H;
      const actx = artC.getContext("2d") as CanvasRenderingContext2D;
      actx.drawImage(img, 0, 0, W, H);
      const art = actx.getImageData(0, 0, W, H).data;
      const inkU8 = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) {
        const a = art[i * 4 + 3];
        if (a < req.inkThresholdAlpha) continue;
        const l = 0.299 * art[i * 4] + 0.587 * art[i * 4 + 1] + 0.114 * art[i * 4 + 2];
        if (l > req.inkThresholdLuma) continue;
        inkU8[i] = 1;
      }
      let inkBin = "";
      for (let i = 0; i < inkU8.length; i += 0x8000) {
        inkBin += String.fromCharCode.apply(null, Array.from(inkU8.subarray(i, i + 0x8000)) as unknown as number[]);
      }
      const inkB64 = btoa(inkBin);
      const objectMasks: ProbeResult["objectMasks"] = [];
      for (const m of req.maskShapesByObject) {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const ctx = c.getContext("2d") as CanvasRenderingContext2D;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "#fff";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.save();
        ctx.scale(req.scale, req.scale);
        m.shapes.forEach((s, i) => {
          ctx.lineWidth = (m.pads[i] ?? req.fallbackPad) * 2;
          ctx.stroke(new Path2D(s));
        });
        ctx.restore();
        const d = ctx.getImageData(0, 0, W, H).data;
        const bits = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) bits[i] = d[i * 4] > 127 ? 1 : 0;
        let bin = "";
        for (let i = 0; i < bits.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, Array.from(bits.subarray(i, i + 0x8000)) as unknown as number[]);
        }
        objectMasks.push({ id: m.id, b64: btoa(bin) });
      }
      const fullReveals: ProbeResult["fullReveals"] = [];
      for (const g of req.guidePathsByObject) {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const ctx = c.getContext("2d") as CanvasRenderingContext2D;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "#fff";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.save();
        ctx.scale(req.scale, req.scale);
        g.guides.forEach((s, i) => {
          ctx.lineWidth = (g.radii[i] ?? req.fallbackRadius) * 2 * req.scale;
          ctx.stroke(new Path2D(s));
        });
        ctx.restore();
        const d = ctx.getImageData(0, 0, W, H).data;
        const bits = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) bits[i] = d[i * 4] > 127 ? 1 : 0;
        let bin = "";
        for (let i = 0; i < bits.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, Array.from(bits.subarray(i, i + 0x8000)) as unknown as number[]);
        }
        fullReveals.push({ id: g.id, b64: btoa(bin) });
      }
      return {
        width: W,
        height: H,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        registrationErrorPx: registrationError,
        inkB64,
        objectMasks,
        fullReveals,
      };
    }, request);
    await context.close();
    const decode = (b64: string): Uint8Array => new Uint8Array(Buffer.from(b64, "base64"));
    const planes: RegisteredInkPlanes = {
      width: result.width,
      height: result.height,
      ink: decode(result.inkB64),
      objectMasks: new Map(result.objectMasks.map((m) => [m.id, decode(m.b64)])),
      fullReveals: new Map(result.fullReveals.map((m) => [m.id, decode(m.b64)])),
    };
    // Issue #121 F-4a — the receipt carries the probe's MEASURED px
    // deviation (|Δw| + |Δh|, 0 = exact registration), not a binary
    // mismatch flag: "registration error 1px" now means one pixel of real
    // deviation, and a 3px skew reports 3 — the docstring's contract.
    const regErr = result.registrationErrorPx;
    return { planes, registrationError: regErr };
  } finally {
    await browser.close();
  }
}

/**
 * THE GATE: probe + metrics in one call. Returns the certification; the
 * caller (benchmark) refuses uncertified assets, the battery pins the
 * thresholds. `guides` must flatten cleanly (the registration validator
 * already guaranteed it).
 */
export async function certifyRegisteredInk(
  ri: RegisteredInkAsset,
  artworkSvg: string,
  opts: ProbeOptions = {}
): Promise<RegisteredInkCertification> {
  // Touch the geometry once so malformed guide data fails here, loudly,
  // rather than inside the browser probe.
  for (const o of ri.objects) {
    for (const g of o.guides) pathSegments(g.pathData);
  }
  const { planes, registrationError } = await probeRegisteredInkPlanes(ri, artworkSvg, opts);
  return certifyCoverage(ri, planes, registrationError);
}
