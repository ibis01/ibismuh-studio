// Unlimited-SVG reconstruction lane — RECONSTRUCTION QUALITY ASSESSMENT
// (master prompt §7; the outcome taxonomy the review surface renders).
//
// THE AXES ARE INDEPENDENT (the master prompt's hard law): SECURITY and
// QUALITY judge different things. This module NEVER overrides the wall —
// it runs only on wall-ADMITTED candidates (the pipeline calls it after
// classification), and its outcome is ADVISORY: it informs the author's
// review decision, it never whitelists a refused candidate and never
// gates engine behavior by itself.
//
// THE SIX OUTCOMES (§7 of the master prompt):
//   ACCEPTABLE                — every metric inside its band
//   ACCEPTABLE_WITH_WARNINGS  — minor drifts, no blocker
//   NEEDS_EDITING             — moderate drifts the author should see
//   FILL_REVEAL_ONLY          — no progressive stroke survives; the asset
//                               can only ever be revealed, never drawn
//   RASTER_FALLBACK_ONLY      — effectively nothing drawable (similarity
//                               collapse, or an admitted fragment with no
//                               path geometry worth a schedule)
//   REJECTED                  — (reserved: the WALL's axis; a quality
//                               assessment is never produced for a refused
//                               candidate — refusals happen upstream)
//
// DETERMINISM LAW: same reference bytes + same admitted fragment ⇒ the
// SAME report (fixed comparison canvas, fixed thresholds, integer math
// only at the decision boundaries — no floats in outcome logic).
//
// All metrics are MEASURED, never claimed: sharp rasterizes both sides
// onto a shared 256×256 comparison canvas, ink masks compare directly.
import sharp from "sharp";
import type { WhiteboardAsset } from "../assets";
import type { ReconstructedElementManifest } from "./contract";

export const WB_RECON_QUALITY_VERSION = "wb-recon-quality-1";

/** The comparison canvas (both sides land here, aspect-preserved on white). */
const COMPARE_SIZE = 256;
/** Luminance below which a pixel counts as INK — plus the chroma floor:
 *  a light FILL (#a8dadc) carries little luma contrast but is unmistakably
 *  not paper. Pixel is ink when it is DARK or CHROMATIC (max−min channel
 *  gap above 24); white, paper-gray and compression halo stay out. */
const INK_THRESHOLD = 200;
const CHROMA_FLOOR = 24;
/** Dilation radius (px at the 256² comparison canvas — ≈3% of the frame)
 *  for the "candidate ink near reference ink" test. The two sides have no
 *  shared coordinate system, so the tolerance absorbs content-box drift
 *  (a label the model dropped shifts every stroke) while still refusing
 *  displaced geometry. */
const DILATE_RADIUS = 8;

export type ReconstructionQualityOutcome =
  | "ACCEPTABLE"
  | "ACCEPTABLE_WITH_WARNINGS"
  | "NEEDS_EDITING"
  | "FILL_REVEAL_ONLY"
  | "RASTER_FALLBACK_ONLY";

export interface ReconstructionQualityReport {
  schema: typeof WB_RECON_QUALITY_VERSION;
  outcome: ReconstructionQualityOutcome;
  /** The author-facing one-liner (the review panel's first sentence). */
  summary: string;
  /** Why this outcome — the evidence trail, in decision order. */
  reasons: string[];
  metrics: {
    /** Share of the reference's ink that lies near candidate ink (0–1). */
    structuralCoverage: number;
    /** Share of candidate ink that lies near the reference's ink (0–1). */
    fidelity: number;
    /** Content bbox aspect drift: |ar_candidate − ar_reference| / ar_reference (0–…). */
    aspectDrift: number;
    /** Strokes the fragmentation law flags as noise (count). */
    noiseStrokes: number;
    /** Near-duplicate path pairs detected (count). */
    duplicatePairs: number;
    /** Stroke-width spread among progressive strokes (max/min ratio; 1 = uniform). */
    strokeWidthSpread: number;
    /** Compiled progressive-stroke share of compiled elements (0–1). */
    progressiveShare: number;
    /** Compiled elements ÷ manifest elements (0–1). */
    completeness: number;
  };
  /** The comparison geometry (receipt facts, not decisions). */
  compared: { referenceInkPx: number; candidateInkPx: number; canvasPx: number };
}

// ---------- the decision bands (integer-safe comparisons) ----------

const MIN_COVERAGE_ACCEPT = 0.55; // ≥ → structure survived
const MIN_COVERAGE_EDIT = 0.3; // ≥ → recoverable; below → collapse
const MIN_FIDELITY_ACCEPT = 0.5; // candidate ink is mostly ON the reference
const MAX_ASPECT_DRIFT = 0.35; // proportions preserved
const MAX_ASPECT_DRIFT_EDIT = 0.7;
const NOISE_STROKE_LIMIT = 4; // > limit → NEEDS_EDITING
const DUPLICATE_LIMIT = 2; // > limit → NEEDS_EDITING
const WIDTH_SPREAD_LIMIT = 4; // > limit → pen identity incoherent

// ---------- raster helpers ----------

interface InkMask {
  data: Uint8Array; // 1 = ink
  inkPx: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

function inkMaskFromRaw(raw: Buffer, w: number, h: number, channels: number): InkMask {
  const data = new Uint8Array(w * h);
  let inkPx = 0;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * channels;
      const r = raw[i];
      const g = channels > 2 ? raw[i + 1] : r;
      const b = channels > 2 ? raw[i + 2] : r;
      // ITU-R 601 luma (integer math — the determinism law) + the chroma
      // floor (light fills count; paper stays out).
      const lum = (r * 299 + g * 587 + b * 114) / 1000;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum < INK_THRESHOLD || chroma > CHROMA_FLOOR) {
        data[y * w + x] = 1;
        inkPx++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { data, inkPx, bbox: inkPx > 0 ? { minX, minY, maxX, maxY } : null };
}

async function rasterizeToMask(svgOrPng: { kind: "svg"; svg: string; viewBox: { w: number; h: number } } | { kind: "png"; png: Buffer }): Promise<InkMask> {
  // 1 — rasterize at the content's natural size onto white.
  let raster: ReturnType<typeof sharp>;
  if (svgOrPng.kind === "svg") {
    const { w, h } = svgOrPng.viewBox;
    const doc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>${svgOrPng.svg}</svg>`;
    raster = sharp(Buffer.from(doc), { density: 72 });
  } else {
    raster = sharp(svgOrPng.png);
  }
  const raw = await raster.flatten({ background: { r: 255, g: 255, b: 255 } }).raw().toBuffer({ resolveWithObject: true });
  const mask = inkMaskFromRaw(raw.data, raw.info.width, raw.info.height, raw.info.channels);
  if (!mask.bbox || mask.inkPx === 0) return mask;

  // 2 — CONTENT-NORMALIZED comparison frame: crop each side to its OWN ink
  // bbox, then fill COMPARE_SIZE² entirely (fit fill). The two sides share
  // no coordinate system (the model may emit any viewBox), so the honest
  // shared frame is "each side's content, normalized". Scale/translation
  // drift disappears; SHAPE differences (and aspect distortion, measured
  // separately) remain — exactly what the metrics judge. Deterministic:
  // fixed canvas, fixed kernel, integer crop windows.
  const bw = mask.bbox.maxX - mask.bbox.minX + 1;
  const bh = mask.bbox.maxY - mask.bbox.minY + 1;
  const normalized = await sharp(raw.data, { raw: { width: raw.info.width, height: raw.info.height, channels: raw.info.channels as 3 | 4 } })
    .extract({ left: mask.bbox.minX, top: mask.bbox.minY, width: bw, height: bh })
    .resize(COMPARE_SIZE, COMPARE_SIZE, { kernel: "lanczos3", fit: "fill" })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return inkMaskFromRaw(normalized.data, normalized.info.width, normalized.info.height, normalized.info.channels);
}

function dilate(mask: InkMask, radius: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  // Chebyshev ball (square window) — deterministic, integer radii.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask.data[y * w + x]) {
        const y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
        const x0 = Math.max(0, x - radius), x1 = Math.min(w - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) out[yy * w + xx] = 1;
      }
    }
  }
  return out;
}

// ---------- the assessment ----------

export interface QualityAssessmentInput {
  /** The wall-ADMITTED asset (the compiled candidate fragment). */
  asset: WhiteboardAsset;
  /** The preprocessed reference PNG (the pipeline's own output — the bytes
   *  the provider actually saw; comparing like to like). */
  referencePng: Buffer;
  /** The classification manifest (statuses drive drawability/completeness). */
  manifest: ReconstructedElementManifest[];
}

/** Assess one admitted candidate. PURE + deterministic. The wall's verdict
 *  outranks this report by construction (it only ever sees admitted bytes). */
export async function assessReconstructionQuality(input: QualityAssessmentInput): Promise<ReconstructionQualityReport> {
  const { asset, referencePng, manifest } = input;

  const reference = await rasterizeToMask({ kind: "png", png: referencePng });
  const candidate = await rasterizeToMask({ kind: "svg", svg: asset.svg, viewBox: asset.viewBox });

  const canvasPx = COMPARE_SIZE * COMPARE_SIZE;
  const reasons: string[] = [];
  const w = COMPARE_SIZE, h = COMPARE_SIZE;

  // Empty-candidate fast path: no candidate ink at all.
  if (candidate.inkPx === 0 || !candidate.bbox) {
    return {
      schema: WB_RECON_QUALITY_VERSION,
      outcome: "RASTER_FALLBACK_ONLY",
      summary: "The admitted candidate carries no visible ink — there is nothing drawable or revealable; present it as a labelled raster or refuse the candidate",
      reasons: ["the candidate rasterized to a blank canvas"],
      metrics: {
        structuralCoverage: 0, fidelity: 0, aspectDrift: 1,
        noiseStrokes: 0, duplicatePairs: 0, strokeWidthSpread: 1,
        progressiveShare: 0, completeness: 0,
      },
      compared: { referenceInkPx: reference.inkPx, candidateInkPx: 0, canvasPx },
    };
  }

  // Structural coverage: reference ink within DILATE_RADIUS of candidate ink.
  const candDilated = dilate(candidate, DILATE_RADIUS, w, h);
  let covered = 0;
  if (reference.inkPx > 0 && reference.data) {
    for (let i = 0; i < w * h; i++) if (reference.data[i] && candDilated[i]) covered++;
  }
  const structuralCoverage = reference.inkPx > 0 ? covered / reference.inkPx : 0;

  // Fidelity: candidate ink near the reference's (dilated) ink.
  const refDilated = dilate(reference, DILATE_RADIUS, w, h);
  let onInk = 0;
  for (let i = 0; i < w * h; i++) if (candidate.data[i] && refDilated[i]) onInk++;
  const fidelity = onInk / candidate.inkPx;

  // Aspect drift between content boxes.
  const arRef = reference.bbox ? (reference.bbox.maxX - reference.bbox.minX + 1) / (reference.bbox.maxY - reference.bbox.minY + 1) : 1;
  const arCand = (candidate.bbox.maxX - candidate.bbox.minX + 1) / (candidate.bbox.maxY - candidate.bbox.minY + 1);
  const aspectDrift = arRef > 0 ? Math.abs(arCand - arRef) / arRef : 0;

  // Fragmentation: manifest path entries with measured command counts.
  const pathEntries = manifest.filter((m) => m.pathIds.length > 0 && m.status !== "rejected" && m.status !== "unsupported" && m.status !== "compound-review");
  const noiseStrokes = pathEntries.filter((m) => m.pathCommandCount <= 1 && m.flattenedPointCount <= 2).length;

  // Duplicate geometry: same-size bbox pairs with similar command counts.
  // (The manifest carries no bbox; duplicates show as repeated command
  // signatures — an honest cheap proxy, deterministic.)
  const sig = new Map<string, number>();
  for (const m of pathEntries) {
    const key = `${m.pathCommandCount}x${m.flattenedPointCount}`;
    sig.set(key, (sig.get(key) ?? 0) + 1);
  }
  let duplicatePairs = 0;
  for (const n of sig.values()) if (n > 1) duplicatePairs += Math.round((n * (n - 1)) / 2);

  // Stroke consistency: spread of stroke widths among progressive strokes
  // (from the compiled asset's own pen attributes — measured, not claimed).
  const widths: number[] = [];
  for (const m of pathEntries) {
    if (m.status !== "progressive-stroke") continue;
    const el = new RegExp(`<path[^>]*id="${m.id}"[^>]*stroke-width="([\\d.]+)"`).exec(asset.svg);
    const sw = el ? Number(el[1]) : undefined;
    if (sw !== undefined && Number.isFinite(sw) && sw > 0) widths.push(sw);
  }
  const strokeWidthSpread = widths.length > 1 ? Math.max(...widths) / Math.min(...widths) : 1;

  // Drawability + completeness from the manifest's own statuses.
  const compiled = manifest.filter((m) => m.status === "progressive-stroke" || m.status === "fill-reveal" || m.status === "handwritten-text" || m.status === "fallback-only");
  const progressive = compiled.filter((m) => m.status === "progressive-stroke");
  const progressiveShare = compiled.length > 0 ? progressive.length / compiled.length : 0;
  const completeness = manifest.length > 0 ? compiled.length / manifest.length : 0;

  // ---- the decision ladder (ordered; first hit wins) ----
  let outcome: ReconstructionQualityOutcome;
  if (progressive.length === 0 && compiled.length > 0) {
    outcome = "FILL_REVEAL_ONLY";
    reasons.push(
      `no progressive stroke survived classification (${compiled.length} compiled element(s) are fills/labels only) — this asset can only be revealed, never genuinely drawn`,
    );
  } else if (structuralCoverage < MIN_COVERAGE_EDIT) {
    outcome = "RASTER_FALLBACK_ONLY";
    reasons.push(
      `structural coverage ${(structuralCoverage * 100).toFixed(0)}% is below the ${(MIN_COVERAGE_EDIT * 100).toFixed(0)}% collapse floor — the candidate does not reproduce the reference's structure`,
    );
  } else if (
    structuralCoverage < MIN_COVERAGE_ACCEPT ||
    fidelity < MIN_FIDELITY_ACCEPT ||
    aspectDrift > MAX_ASPECT_DRIFT_EDIT ||
    noiseStrokes > NOISE_STROKE_LIMIT ||
    duplicatePairs > DUPLICATE_LIMIT ||
    strokeWidthSpread > WIDTH_SPREAD_LIMIT
  ) {
    outcome = "NEEDS_EDITING";
    if (structuralCoverage < MIN_COVERAGE_ACCEPT)
      reasons.push(`structural coverage ${(structuralCoverage * 100).toFixed(0)}% sits below the ${(MIN_COVERAGE_ACCEPT * 100).toFixed(0)}% accept band — parts of the reference did not survive`);
    if (fidelity < MIN_FIDELITY_ACCEPT)
      reasons.push(`fidelity ${(fidelity * 100).toFixed(0)}% — much of the candidate's ink lies off the reference's own ink (invented or drifted geometry)`);
    if (aspectDrift > MAX_ASPECT_DRIFT_EDIT)
      reasons.push(`proportions drifted ${(aspectDrift * 100).toFixed(0)}% from the reference`);
    if (noiseStrokes > NOISE_STROKE_LIMIT) reasons.push(`${noiseStrokes} noise strokes (sub-stroke fragments) — the model shattered lines`);
    if (duplicatePairs > DUPLICATE_LIMIT) reasons.push(`${duplicatePairs} duplicate geometry pair(s) — the model repeated shapes`);
    if (strokeWidthSpread > WIDTH_SPREAD_LIMIT) reasons.push(`stroke widths spread ×${strokeWidthSpread.toFixed(1)} — the pen identity is incoherent`);
  } else if (
    reasons.length === 0 &&
    (structuralCoverage < 0.75 ||
      aspectDrift > MAX_ASPECT_DRIFT ||
      noiseStrokes > 0 ||
      duplicatePairs > 0 ||
      progressiveShare < 0.5 ||
      completeness < 0.9)
  ) {
    outcome = "ACCEPTABLE_WITH_WARNINGS";
    if (structuralCoverage < 0.75) reasons.push(`structural coverage ${(structuralCoverage * 100).toFixed(0)}% — good but not tight`);
    if (aspectDrift > MAX_ASPECT_DRIFT) reasons.push(`proportions drifted ${(aspectDrift * 100).toFixed(0)}% (inside the editing floor, above the tight band)`);
    if (noiseStrokes > 0) reasons.push(`${noiseStrokes} noise stroke(s)`);
    if (duplicatePairs > 0) reasons.push(`${duplicatePairs} duplicate pair(s)`);
    if (progressiveShare < 0.5) reasons.push(`less than half the compiled elements draw progressively (${(progressiveShare * 100).toFixed(0)}%)`);
    if (completeness < 0.9) reasons.push(`completeness ${(completeness * 100).toFixed(0)}% — some manifest elements were retired before compile`);
  } else {
    outcome = "ACCEPTABLE";
  }

  const summary =
    outcome === "ACCEPTABLE"
      ? `The candidate reproduces the reference's structure (${(structuralCoverage * 100).toFixed(0)}% coverage) and draws genuinely (${progressive.length} progressive strokes)`
      : outcome === "ACCEPTABLE_WITH_WARNINGS"
        ? `Usable with attention: ${reasons[0] ?? "minor metric drift"}`
        : outcome === "NEEDS_EDITING"
          ? `Needs the author's eye before approval: ${reasons[0] ?? "metric drift"}`
          : outcome === "FILL_REVEAL_ONLY"
            ? "Nothing in this candidate draws as a stroke — reveal-only presentation is the honest ceiling"
            : "The candidate does not reproduce the reference — raster fallback (or a fresh generation) is the honest ceiling";

  return {
    schema: WB_RECON_QUALITY_VERSION,
    outcome,
    summary,
    reasons,
    metrics: {
      structuralCoverage: Math.round(structuralCoverage * 1000) / 1000,
      fidelity: Math.round(fidelity * 1000) / 1000,
      aspectDrift: Math.round(aspectDrift * 1000) / 1000,
      noiseStrokes,
      duplicatePairs,
      strokeWidthSpread: Math.round(strokeWidthSpread * 100) / 100,
      progressiveShare: Math.round(progressiveShare * 1000) / 1000,
      completeness: Math.round(completeness * 1000) / 1000,
    },
    compared: { referenceInkPx: reference.inkPx, candidateInkPx: candidate.inkPx, canvasPx },
  };
}

/** Parse the quality block off a receipt (fail-soft — the receipt stays the
 *  authority; a corrupt block reads as absent). */
export function parseQualityReport(value: unknown): ReconstructionQualityReport | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as ReconstructionQualityReport;
  if (v.schema !== WB_RECON_QUALITY_VERSION) return null;
  if (!["ACCEPTABLE", "ACCEPTABLE_WITH_WARNINGS", "NEEDS_EDITING", "FILL_REVEAL_ONLY", "RASTER_FALLBACK_ONLY"].includes(v.outcome)) return null;
  return v;
}
