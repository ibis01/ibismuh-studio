// Draft-only sequence utilities. No API, asset authorization, render or
// narration artifacts: the existing server remains the authority on saving.
import type {PhotoSignalSelection} from "./authored-photo-signal";
import {AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS,type AuthoredSlideAssetDTO } from "./authored-slides-contract";

export interface AuthoredSequenceRow {
  key: number;
  layout: "statement" | "steps" | "bars" | "photo";
  durationMs: number;
  headline: string;
  narration: string;
  source: string;
  steps: string[];
  bars: { label: string; value: string }[];
  image: AuthoredSlideAssetDTO | null;
  imageBusy: boolean;
  fit: "contain" | "cover";
  photoSignal?:PhotoSignalSelection;
  presentation?:"guided-flow-v1"|"diagram-focus-v1"|"portrait-detail-v1"|"landscape-detail-v1"|"portrait-feature-v2"|"landscape-feature-v2";
}

export function sequenceLimits(narrated: boolean, shortDuration=false) {
  return narrated ? { minRows: 8, maxRows: 10, minMs: shortDuration?AUTHORED_SHORT_NARRATED_MIN_MS:AUTHORED_NARRATED_MIN_MS, maxMs: 90_000, minSlideMs: 6000, maxSlideMs: 12000 }
    : { minRows: 3, maxRows: 7, minMs: 0, maxMs: 30_000, minSlideMs: 2000, maxSlideMs: 8000 };
}

export function sequenceTiming(rows: readonly AuthoredSequenceRow[]) {
  let totalMs = 0;
  const entries = rows.map((row, index) => {
    const startMs = totalMs;
    totalMs += row.durationMs;
    return { row, index, startMs, endMs: totalMs };
  });
  return { entries, totalMs };
}

/** UI preflight only; the real authored deck validation still runs on save. */
export function duplicateSequenceReason(rows: readonly AuthoredSequenceRow[], key: number, narrated: boolean, disabled = false): string | null {
  const limits = sequenceLimits(narrated);
  if (disabled || rows.some(row => row.imageBusy)) return "Finish the current operation first.";
  const source = rows.find(row => row.key === key);
  if (!source) return "Slide no longer exists.";
  if (rows.length >= limits.maxRows) return `Maximum ${limits.maxRows} slides for this deck.`;
  if (rows.some(row => !Number.isSafeInteger(row.durationMs) || row.durationMs % 1000 !== 0 || row.durationMs < limits.minSlideMs || row.durationMs > limits.maxSlideMs)) return "Set a valid slide duration first.";
  if (sequenceTiming(rows).totalMs + source.durationMs > limits.maxMs) return `Copy would exceed the ${limits.maxMs / 1000}s maximum. Shorten the deck first.`;
  if (source.layout === "photo" && !source.image) return "Choose an approved photo before copying this photo slide.";
  return null;
}

export function duplicateSequenceRow(rows: readonly AuthoredSequenceRow[], key: number, nextKey: number, narrated: boolean, disabled = false): AuthoredSequenceRow[] | null {
  if (duplicateSequenceReason(rows, key, narrated, disabled) || !Number.isSafeInteger(nextKey) || rows.some(row => row.key === nextKey)) return null;
  const index = rows.findIndex(row => row.key === key);
  const source = rows[index];
  // Copy only draft data. Asset DTO is a reference to the same library image,
  // not an approval; the saved revision revalidates rights and bytes. No
  // generated narration/mix/preview/render artifacts are part of this shape.
  const duplicate: AuthoredSequenceRow = {
    key: nextKey, layout: source.layout, headline: source.headline, durationMs: source.durationMs,
    narration: source.narration, source: source.source, steps: [...source.steps],
    bars: source.bars.map(bar => ({ label: bar.label, value: bar.value })),
    image: source.image && (source.layout === "photo" || source.layout === "steps") ? {
      assetId: source.image.assetId, contentHash: source.image.contentHash,
      width: source.image.width, height: source.image.height, bytes: source.image.bytes,
      licenseLabel: source.image.licenseLabel, licenseUrl: source.image.licenseUrl,
      sourcePageUrl: source.image.sourcePageUrl, attributionText: source.image.attributionText,
      previewUrl: source.image.previewUrl,
    } : null, imageBusy: false, fit: source.fit,...(source.presentation?{presentation:source.presentation}:{}),...(source.photoSignal?{photoSignal:{...source.photoSignal,region:{...source.photoSignal.region}}}:{}),
  };
  return [...rows.slice(0, index + 1), duplicate, ...rows.slice(index + 1)];
}
