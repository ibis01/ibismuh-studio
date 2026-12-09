// Unlimited-SVG reconstruction lane — THE PIPELINE ORCHESTRATOR
// (master prompt §6; the target workflow, one function per stage).
//
//   reference image
//     → preprocess (2048 policy)
//     → provider.reconstruct          [EXTERNAL worker; never in-process]
//     → raw SVG candidate + receipt
//     → census (unsupported features, BEFORE sanitization)
//     → deterministic normalization (finiteness gate, compound split, …)
//     → STRICT SVG SECURITY ADMISSION — the EXISTING wall, unmodified
//       (validateUploadedSvg: transport → sniff → sanitize → budgets → W3)
//     → classification (honest statuses, roles, draw-order candidate)
//     → manifest + receipt
//
// The output is a CANDIDATE, never an approved asset (§9.2). Approval is a
// separate, explicit act (the approve route → compile → saveVideoUpload).
// Every failure produces a RECEIPT with the reason — the raw output and the
// candidate document stay recoverable for audit (§6.2), whatever happened.
import type {
  ReconstructionInput,
  ReconstructionOptions,
  ReconstructionResult,
  SvgReconstructionProvider,
} from "./contract";
import { WB_RECON_RAW_MAX_BYTES } from "./contract";
import { preprocessForReconstruction } from "./preprocess";
import { censusUnsupportedFeatures, extractSvgSpan, structureCensus } from "./extract";
import { normalizeReconstructedSvg } from "./normalize";
import { classificationForAsset } from "./compile";
import { assessReconstructionQuality } from "./quality";
import { fillManifestSummary, newReceipt, sha256, serializeReceipt, type ReconstructionImportReceipt } from "./receipts";
import { validateUploadedSvg } from "../upload";
import type { WhiteboardAsset } from "../assets";
import type { ReconstructedElementManifest } from "./contract";

export interface PipelineSuccess {
  ok: true;
  candidateId: string;
  rawSvg: string;
  normalizedDocument: string;
  asset: WhiteboardAsset;
  manifest: ReconstructedElementManifest[];
  byStatus: Record<string, number>;
  compiledOrder: string[];
  receipt: ReconstructionImportReceipt;
  receiptJson: string;
}

export interface PipelineRejection {
  ok: false;
  candidateId: string;
  /** The raw output (when one exists) — the caller persists it for audit. */
  rawSvg: string | null;
  receipt: ReconstructionImportReceipt;
  receiptJson: string;
}

export type PipelineOutcome = PipelineSuccess | PipelineRejection;

export interface PipelineParams {
  candidateId: string;
  input: ReconstructionInput;
  provider: SvgReconstructionProvider;
  options?: ReconstructionOptions;
  /** Built-ins + existing uploads + approved candidates — the wall's
   *  id-collision set (the SAME law an upload route passes). */
  reservedIds: ReadonlySet<string>;
}

export async function runReconstructionPipeline(params: PipelineParams): Promise<PipelineOutcome> {
  const { candidateId, provider } = params;
  const startedAt = new Date().toISOString();
  const sourceHash = sha256(params.input.image);

  // The preprocess result is needed for the receipt even on provider
  // failure — preprocess first, build the skeleton receipt, then fill it.
  let pre: Awaited<ReturnType<typeof preprocessForReconstruction>>;
  try {
    pre = await preprocessForReconstruction(params.input);
  } catch (err) {
    const receipt = newReceipt({
      candidateId,
      sourceHash,
      sourceMime: params.input.mime,
      sourceWidth: 0,
      sourceHeight: 0,
      sourceBytes: params.input.image.length,
      generation: null,
      startedAt,
    });
    receipt.status = "rejected";
    receipt.rejected = { reason: "preprocessing failed", errors: [err instanceof Error ? err.message : String(err)] };
    return { ok: false, candidateId, rawSvg: null, receipt, receiptJson: serializeReceipt(receipt) };
  }

  // Provider dispatch — an unavailable provider throws; a reachable one
  // that produced nothing returns { svgText: null }.
  let generation: ReconstructionResult;
  try {
    generation = await provider.reconstruct({ image: pre.png, mime: "image/png" }, params.options ?? {});
  } catch (err) {
    const receipt = newReceipt({
      candidateId,
      sourceHash,
      sourceMime: params.input.mime,
      sourceWidth: params.input.image.length > 0 ? pre.contentWidth : 0,
      sourceHeight: params.input.image.length > 0 ? pre.contentHeight : 0,
      sourceBytes: params.input.image.length,
      generation: null,
      startedAt,
    });
    receipt.provider.id = provider.id;
    receipt.status = "rejected";
    const message = err instanceof Error ? err.message : String(err);
    receipt.rejected = { reason: "provider unavailable or inference failed", errors: [message] };
    return { ok: false, candidateId, rawSvg: null, receipt, receiptJson: serializeReceipt(receipt) };
  }

  const receipt = newReceipt({
    candidateId,
    sourceHash,
    sourceMime: params.input.mime,
    sourceWidth: pre.contentWidth,
    sourceHeight: pre.contentHeight,
    sourceBytes: params.input.image.length,
    generation: generation.receipt,
    startedAt,
  });
  receipt.preprocessing.inputWidth = pre.contentWidth;
  receipt.preprocessing.inputHeight = pre.contentHeight;
  receipt.preprocessing.paddedSize = pre.paddedSize;
  receipt.preprocessing.alphaPolicy = pre.alphaPolicy;
  receipt.provider.id = generation.receipt.providerId;
  receipt.provider.model = generation.receipt.model;
  receipt.provider.modelRevision = generation.receipt.modelRevision;
  receipt.provider.temperature = generation.receipt.temperature;
  receipt.provider.maxTokens = generation.receipt.maxTokens;
  receipt.provider.implementation = generation.receipt.implementation;
  receipt.provider.latencyMs = generation.receipt.latencyMs;
  receipt.provider.peakVramMb = generation.receipt.peakVramMb;
  receipt.provider.tokenCount = generation.receipt.tokenCount;
  receipt.rawOutput.hash = generation.receipt.rawOutputHash;
  receipt.rawOutput.bytes = generation.receipt.rawBytes;

  const fail = (reason: string, rawSvg: string | null, errors: string[]): PipelineRejection => {
    receipt.status = "rejected";
    receipt.rejected = { reason, errors };
    receipt.timestamps.completedAt = new Date().toISOString();
    return { ok: false, candidateId, rawSvg, receipt, receiptJson: serializeReceipt(receipt) };
  };

  if (generation.svgText === null) {
    return fail(generation.error ?? "the provider produced no SVG output", null, [generation.error ?? "no output"]);
  }
  const rawSvg = generation.svgText;
  if (Buffer.byteLength(rawSvg, "utf8") > WB_RECON_RAW_MAX_BYTES) {
    return fail("the raw output exceeds the raw-output wall (fail-closed, never truncated)", rawSvg, [
      `raw output is ${Buffer.byteLength(rawSvg, "utf8")} bytes — the wall is ${WB_RECON_RAW_MAX_BYTES}`,
    ]);
  }

  // Extraction + census (BEFORE any sanitization — the census law).
  const span = extractSvgSpan(rawSvg);
  if ("error" in span) {
    return fail("no complete SVG document in the raw output", rawSvg, [span.error]);
  }
  receipt.rawOutput.complete = true;
  receipt.census.unsupported = censusUnsupportedFeatures(rawSvg);
  receipt.census.rawStructure = structureCensus(span.svg);

  // Deterministic normalization.
  const normalized = normalizeReconstructedSvg(span.svg, { idSeed: candidateId });
  if (!normalized.ok) {
    return fail("normalization failed (fail-closed)", rawSvg, normalized.errors);
  }
  receipt.normalization.warnings = normalized.warnings;
  receipt.normalization.compoundReviewCount = normalized.compoundReview.length;
  receipt.normalization.droppedCount = normalized.dropped.length;
  receipt.normalization.normalizedOutputHash = sha256(normalized.svg);

  // THE WALL — the existing admission, unmodified. A candidate that fails
  // any gate is a rejected candidate WITH a receipt (never a weakened pass).
  const wall = validateUploadedSvg(Buffer.from(normalized.svg, "utf8"), `${candidateId}.svg`, params.reservedIds);
  if (!wall.ok) {
    receipt.admission = { wall: "validateUploadedSvg", ok: false, errors: wall.errors, paths: 0, texts: 0, commands: 0 };
    return fail("the candidate failed the existing SVG security admission", rawSvg, wall.errors);
  }
  receipt.admission = { wall: "validateUploadedSvg", ok: true, errors: [], paths: wall.paths, texts: wall.texts, commands: wall.commands };
  receipt.census.admittedStructure = structureCensus(wall.asset.svg);

  // Classification on the ADMITTED fragment + manifest compile (the ONE
  // seam the approval route re-runs at approval time). The retired entries
  // (fill-compounds, dropped elements) ride the manifest honestly.
  const classification = classificationForAsset(wall.asset, candidateId, normalized.compoundReview, normalized.dropped);
  fillManifestSummary(receipt, classification.manifest);
  // The §8 sequencing version that produced the drawOrder proposal — the
  // review surface names it (additive receipt fact, never a decision).
  receipt.manifest.sequenceVersion = classification.sequenceVersion;
  const asset = classification.asset;
  receipt.compiledAsset = {
    id: asset.id,
    bytes: Buffer.byteLength(asset.svg, "utf8"),
    drawOrderDepth: classification.compiledOrder.length,
    penGroups: Object.keys(asset.penGroups ?? {}).length,
  };

  // §7 — the QUALITY ASSESSMENT (advisory axis, independent of the wall's
  // verdict, which already PASSED to reach this line). Deterministic raster
  // comparison + the six-outcome taxonomy. A failure here degrades to "no
  // quality report" (the receipt stays valid; the review surface renders
  // the honest absence) — never a crashed job.
  try {
    const quality = await assessReconstructionQuality({
      asset,
      referencePng: pre.png,
      manifest: classification.manifest,
    });
    receipt.quality = quality;
  } catch {
    receipt.quality = null;
  }

  receipt.timestamps.completedAt = new Date().toISOString();

  return {
    ok: true,
    candidateId,
    rawSvg,
    normalizedDocument: normalized.svg,
    asset,
    manifest: classification.manifest,
    byStatus: classification.byStatus,
    compiledOrder: classification.compiledOrder,
    receipt,
    receiptJson: serializeReceipt(receipt),
  };
}
