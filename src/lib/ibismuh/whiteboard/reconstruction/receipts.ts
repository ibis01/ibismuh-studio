// Unlimited-SVG reconstruction lane — VALIDATION RECEIPTS (master prompt
// §6 receipts.ts / §7.4). Every candidate carries a complete receipt: input
// hashes, provider facts, preprocessing, census, normalization warnings,
// the wall's verdict, the manifest summary, and (on rejection) the reason.
// The receipt is the audit trail that makes §6.2's four representations
// recoverable and the approval auditable (§9.2).
import { createHash } from "node:crypto";
import type {
  RawGenerationReceipt,
  ReconstructionCandidateStatus,
  ReconstructedElementManifest,
} from "./contract";
import { RECONSTRUCTION_NORMALIZER_VERSION } from "./contract";
import type { StructureCensus, UnsupportedFeatureCensus } from "./extract";

export function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** The admission wall's compact verdict (what validateUploadedSvg returned,
 *  plus the measured structure). */
export interface AdmissionVerdict {
  wall: "validateUploadedSvg";
  ok: boolean;
  errors: string[];
  paths: number;
  texts: number;
  commands: number;
}

export interface ReconstructionImportReceipt {
  schema: "wb-reconstruction-receipt-1";
  candidateId: string;
  status: ReconstructionCandidateStatus;
  input: {
    sourceHash: string;
    sourceMime: string;
    sourceWidth: number;
    sourceHeight: number;
    sourceBytes: number;
  };
  provider: {
    id: string;
    model: string;
    modelRevision?: string;
    temperature?: number;
    maxTokens?: number;
    implementation: string;
    latencyMs?: number;
    peakVramMb?: number;
    tokenCount?: number;
  };
  preprocessing: {
    inputWidth: number;
    inputHeight: number;
    paddedSize: number;
    alphaPolicy: string;
  };
  rawOutput: {
    hash: string;
    bytes: number;
    /** False = the stream carried no complete <svg> document. */
    complete: boolean;
  };
  census: {
    unsupported: UnsupportedFeatureCensus;
    rawStructure: StructureCensus;
    admittedStructure: StructureCensus | null;
  };
  normalization: {
    version: string;
    warnings: string[];
    compoundReviewCount: number;
    droppedCount: number;
    normalizedOutputHash: string;
    deterministic: true;
  };
  admission: AdmissionVerdict | null;
  manifest: {
    total: number;
    byStatus: Record<string, number>;
    reviewRequired: number;
    drawOrderConfidence: "heuristic" | "author-approved";
    /** WB-RECON review-surface addition — the §8 sequencing version that
     *  produced the drawOrder proposal (the review panel names it; absent
     *  on receipts written before the stamp — the honest absence). */
    sequenceVersion?: string;
  };
  compiledAsset: {
    id: string;
    bytes: number;
    drawOrderDepth: number;
    penGroups: number;
  } | null;
  /** §7 — the ADVISORY quality assessment (independent of the wall; null
   *  when the assessment could not run — the honest absence, never a
   *  fabricated score). Produced ONLY for wall-admitted candidates. */
  quality?: import("./quality").ReconstructionQualityReport | null;
  /** §11 — the author's revision record (approved-with-edits provenance;
   *  null = approved as generated). */
  revision?: { hidden: string[]; reversed: string[] } | null;
  approved: { by: string; at: string } | null;
  rejected: { reason: string; errors: string[] } | null;
  timestamps: { startedAt: string; completedAt: string; approvedAt?: string };
}

/** Build the receipt skeleton (§7.4). Every field the plan names has a home
 *  here; unknown facts stay undefined — never invented. */
export function newReceipt(init: {
  candidateId: string;
  sourceHash: string;
  sourceMime: string;
  sourceWidth: number;
  sourceHeight: number;
  sourceBytes: number;
  generation: RawGenerationReceipt | null;
  startedAt: string;
}): ReconstructionImportReceipt {
  return {
    schema: "wb-reconstruction-receipt-1",
    candidateId: init.candidateId,
    status: "normalized",
    input: {
      sourceHash: init.sourceHash,
      sourceMime: init.sourceMime,
      sourceWidth: init.sourceWidth,
      sourceHeight: init.sourceHeight,
      sourceBytes: init.sourceBytes,
    },
    provider: {
      id: init.generation?.providerId ?? "unknown",
      model: init.generation?.model ?? RECONSTRUCTION_MODEL_FALLBACK,
      modelRevision: init.generation?.modelRevision,
      temperature: init.generation?.temperature,
      maxTokens: init.generation?.maxTokens,
      implementation: init.generation?.implementation ?? "unavailable",
      latencyMs: init.generation?.latencyMs,
      peakVramMb: init.generation?.peakVramMb,
      tokenCount: init.generation?.tokenCount,
    },
    preprocessing: {
      inputWidth: init.generation?.preprocessing.inputWidth ?? init.sourceWidth,
      inputHeight: init.generation?.preprocessing.inputHeight ?? init.sourceHeight,
      paddedSize: init.generation?.preprocessing.paddedSize ?? 2048,
      alphaPolicy: init.generation?.preprocessing.alphaPolicy ?? "composited-white",
    },
    rawOutput: {
      hash: init.generation?.rawOutputHash ?? "",
      bytes: init.generation?.rawBytes ?? 0,
      complete: false,
    },
    census: {
      unsupported: { features: [], total: 0 },
      rawStructure: emptyStructure(),
      admittedStructure: null,
    },
    normalization: {
      version: RECONSTRUCTION_NORMALIZER_VERSION,
      warnings: [],
      compoundReviewCount: 0,
      droppedCount: 0,
      normalizedOutputHash: "",
      deterministic: true,
    },
    admission: null,
    manifest: { total: 0, byStatus: {}, reviewRequired: 0, drawOrderConfidence: "heuristic" },
    compiledAsset: null,
    approved: null,
    rejected: null,
    timestamps: { startedAt: init.startedAt, completedAt: new Date().toISOString() },
  };
}

const RECONSTRUCTION_MODEL_FALLBACK = "unknown";

function emptyStructure(): StructureCensus {
  return {
    elements: 0, paths: 0, groups: 0, texts: 0, defs: 0, gradients: 0,
    images: 0, filters: 0, clipPaths: 0, masks: 0, patterns: 0, uses: 0,
  };
}

export function fillManifestSummary(
  receipt: ReconstructionImportReceipt,
  manifest: ReconstructedElementManifest[]
): void {
  receipt.manifest.total = manifest.length;
  receipt.manifest.byStatus = {};
  for (const m of manifest) receipt.manifest.byStatus[m.status] = (receipt.manifest.byStatus[m.status] ?? 0) + 1;
  receipt.manifest.reviewRequired = manifest.filter((m) => m.reviewRequired).length;
}

/** Deterministic JSON serialization (key insertion order — receipts are
 *  built field-by-field, so double-builds are byte-identical). */
export function serializeReceipt(receipt: ReconstructionImportReceipt): string {
  return JSON.stringify(receipt, null, 2);
}

export function parseReceipt(json: string): ReconstructionImportReceipt | null {
  try {
    const parsed = JSON.parse(json) as ReconstructionImportReceipt;
    if (parsed?.schema !== "wb-reconstruction-receipt-1") return null;
    return parsed;
  } catch {
    return null;
  }
}
