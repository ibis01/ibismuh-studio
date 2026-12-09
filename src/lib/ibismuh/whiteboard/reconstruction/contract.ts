// Unlimited-SVG reconstruction lane — the provider-neutral CONTRACT
// (master prompt §6 / §6.1 / §8.5). Types + the few laws the whole lane
// shares. NO behavior lives here.
//
// The lane's place in the architecture (the one-sentence law):
//   AI creates visual material. Vector processing prepares it. Native
//   Ibismuh engines animate it. The existing compositor renders it.
//
// Four separate representations are maintained end-to-end (§6.2) — none is
// ever collapsed into another:
//   1. the original reference image            ({videoId}/whiteboard/reconstruction/<id>/source.<ext>)
//   2. the raw model output + generation receipt (.../raw.svg + receipt.json)
//   3. the sanitized + normalized candidate     (.../candidate.svg — post-wall fragment inside)
//   4. the approved WhiteboardAsset             (the EXISTING upload seam — saveVideoUpload)
//
// This module never imports model weights, never runs inference, and is
// never imported by page components: the provider adapter is invoked ONLY
// from the queue handler (the worker boundary, master prompt §3.7/§3.8).
import type { WhiteboardAsset } from "../assets";

/** The model the first backend serves (documentation + receipt facts only —
 *  the adapter talks HTTP to an EXTERNAL inference worker; see
 *  unlimited-svg-provider.ts). Published facts are recorded in
 *  docs/whiteboard/unlimited-svg-reconnaissance.md §6. */
export const RECONSTRUCTION_MODEL_ID = "baidu/Unlimited-SVG";

/** §7.4 — every candidate carries the normalizer version in its receipt;
 *  cache keys and reprocessing decisions key off it. Bump on ANY
 *  normalization-behavior change. */
export const RECONSTRUCTION_NORMALIZER_VERSION = "wb-recon-normalizer-1";

/** The raw model output is stored for audit/reprocessing (§6.2) under its
 *  own byte wall — generous enough for 30k-token outputs, far below any
 *  storage quota concern. The wall is on the RAW representation; the
 *  candidate document additionally passes the upload transport wall
 *  (WB_UPLOAD_MAX_BYTES) at admission. */
export const WB_RECON_RAW_MAX_BYTES = 2 * 1024 * 1024;

/** §7.2 — the preprocessing policy, mirroring the published upstream
 *  behavior (reconnaissance doc §6): long edge → 2048 (aspect preserved,
 *  upscale allowed — ImageOps.pad semantics), transparent pixels composited
 *  onto white BEFORE resize, then centered on the padded gray canvas. */
export const RECONSTRUCTION_PREPROCESS = {
  longEdge: 2048,
  alphaPolicy: "composited-white",
  padBackground: "#808080",
} as const;

/** Provider capabilities (§6.1). `available` is a CONFIG fact (an endpoint
 *  is configured), never a health probe result — the queue job is what
 *  discovers a dead endpoint, and its failure must be readable. */
export interface ProviderCapabilities {
  id: string;
  model: string;
  /** The revision the worker serves, when it reports one. Phase 1's first
   *  duty is pinning an explicit revision (reconnaissance §10.2). */
  modelRevision?: string;
  preprocess: { longEdge: number; alphaPolicy: "composited-white" | "preserved"; padBackground: string };
  maxInputBytes: number;
  maxOutputBytes: number;
  available: boolean;
}

export interface ReconstructionInput {
  /** PNG/JPEG/WebP bytes — already through the raster transport sniff
   *  (sniffRasterImage + the byte/dimension walls) by the caller. */
  image: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
}

export interface ReconstructionOptions {
  /** Published guidance: 0 (greedy) for diagrams/CAD; 0.5–0.8 for natural
   *  scenes. Absent = the worker's default (greedy). Recorded on the receipt. */
  temperature?: number;
  maxTokens?: number;
  modelRevision?: string;
}

export interface RawGenerationReceipt {
  providerId: string;
  model: string;
  modelRevision?: string;
  temperature?: number;
  maxTokens?: number;
  /** The preprocessing ACTUALLY applied (post-decode dimensions + policy). */
  preprocessing: {
    inputWidth: number;
    inputHeight: number;
    paddedSize: number;
    alphaPolicy: "composited-white" | "preserved";
  };
  /** sha256 of the raw model output text — the audit anchor for §6.2. */
  rawOutputHash: string;
  rawBytes: number;
  tokenCount?: number;
  latencyMs?: number;
  peakVramMb?: number;
  /** How the output was produced. "fixture-provider" marks battery runs —
   *  it MUST NEVER appear on a production receipt (no fabricated inference
   *  ever, master prompt §3.12). */
  implementation: "external-worker" | "fixture-provider";
  completedAt: string;
}

export interface ReconstructionResult {
  /** null = the worker ran but produced no usable SVG span (still a RESULT
   *  — the receipt records it; the pipeline turns it into a rejected
   *  candidate, not a crashed job). */
  svgText: string | null;
  receipt: RawGenerationReceipt;
  /** Worker-side failure detail when svgText is null. */
  error?: string;
}

/** §6.1 — the provider-neutral seam. Unlimited-SVG is the first backend;
 *  replacing it must not touch admission, normalization, classification,
 *  approval, or rendering. */
export interface SvgReconstructionProvider {
  id: string;
  capabilities(): Promise<ProviderCapabilities>;
  reconstruct(input: ReconstructionInput, options: ReconstructionOptions): Promise<ReconstructionResult>;
}

/** Thrown by providers (and the pipeline) when reconstruction CANNOT run.
 *  The queue job turns this into a readable failed job; approved assets and
 *  every other engine keep rendering (master prompt §3.9, §7 worker law). */
export class ProviderUnavailableError extends Error {
  constructor(message = "the reconstruction provider is unavailable") {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

/** §8.5 — the honest per-element animation-readiness status. Evidence-based
 *  by construction: classify.ts computes it from the sanitized fragment's
 *  own attributes + geometry, never from a provider claim. */
export type GeneratedElementStatus =
  | "progressive-stroke"
  | "fill-reveal"
  | "handwritten-text"
  | "compound-review"
  | "fallback-only"
  | "unsupported"
  | "rejected";

/** §8.3 — conservative semantic roles. Low confidence ⇒ reviewRequired. */
export type ReconstructedElementRole = "outline" | "fill" | "detail" | "label" | "arrow" | "emphasis";

/** §8.5 — per-element preparation metadata. This is EVIDENCE around the
 *  existing contract; it is NOT a competing animation grammar, and none of
 *  it leaks into timing.ts's vocabulary — the schedule reads only the
 *  compiled WhiteboardAsset fields (drawOrder, penGroups, …). */
export interface ReconstructedElementManifest {
  id: string;
  groupId?: string;
  role: ReconstructedElementRole;
  status: GeneratedElementStatus;
  /** ids this element draws after (evidence: bbox containment, group order). */
  dependencies: string[];
  pathIds: string[];
  drawOrderCandidate: number;
  pathCommandCount: number;
  flattenedPointCount: number;
  reviewRequired: boolean;
  /** The evidence trail (why this status/order — readable in the review UI). */
  evidence: string[];
  /** §8 — true when the SEQUENCE plans this stroke to draw from its END
   *  point (pen-travel minimization); the approval route's initial draw
   *  map carries it (the ONE direction authority for uploads). Absent =
   *  draws start→end. */
  reversed?: boolean;
}

/** §8.5 — the candidate's provenance block (rides the receipt + the
 *  approved row's compact meta). */
export interface ReconstructedAssetProvenance {
  sourceHash: string;
  sourceMime: string;
  sourceWidth: number;
  sourceHeight: number;
  provider: string;
  model: string;
  modelRevision?: string;
  temperature?: number;
  preprocessing: {
    inputWidth: number;
    inputHeight: number;
    paddedSize?: number;
    alphaPolicy: "composited-white" | "preserved";
  };
  rawOutputHash: string;
  normalizedOutputHash: string;
  normalizerVersion: string;
  candidateId: string;
}

/** The candidate lifecycle status (§9.2: a generated candidate NEVER becomes
 *  a production asset just because the job completed). */
export type ReconstructionCandidateStatus = "normalized" | "approved" | "rejected";

/** Which representation a stored element belongs to (§6.2 bookkeeping). */
export interface ReconstructionPaths {
  /** Storage keys under {videoId}/whiteboard/reconstruction/{candidateId}/ */
  source: string;
  raw: string;
  candidate: string;
  receipt: string;
  manifest: string;
}

export function reconstructionPaths(videoId: string, candidateId: string): ReconstructionPaths {
  const base = `${videoId}/whiteboard/reconstruction/${candidateId}`;
  return {
    source: `${base}/source`,
    raw: `${base}/raw.svg`,
    candidate: `${base}/candidate.svg`,
    receipt: `${base}/receipt.json`,
    manifest: `${base}/manifest.json`,
  };
}

/** The compiled-asset law: the manifest's approved metadata lands ONLY in
 *  these existing WhiteboardAsset fields (the execution contract stays
 *  authoritative — master prompt §8.5). Compile errors if anything else
 *  would be needed. */
export type CompiledWhiteboardFields = Pick<
  WhiteboardAsset,
  "drawOrder" | "penGroups" | "role" | "textMode" | "tags"
>;
