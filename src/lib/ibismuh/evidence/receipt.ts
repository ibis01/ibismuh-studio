/**
 * evidence/receipt.ts — THE P6 PRODUCTION-EVIDENCE RECEIPT (pure, client-safe).
 *
 * The P6 milestone's law: a lane may be called production-ready only when its
 * intended workflow has a real rendered sample, technical validation,
 * lane-specific QC, appropriate human review, and an honest limitations
 * receipt. This module is the receipt's SCHEMA and its fail-closed validator.
 * It owns NO registry, NO renderer, NO provider — it records evidence about
 * work done by the existing seams.
 *
 * The status vocabulary is the P6 prompt's, exactly:
 *   NOT STARTED / IN PROGRESS / BLOCKED / FALLBACK RENDERED / RENDERED /
 *   MACHINE VERIFIED / AGENT INSPECTED / HUMAN REVIEWED / PRODUCTION APPROVED
 * A fallback render is evidence that the declared degradation path works —
 * it is NOT evidence that the intended provider-backed capability is
 * production-ready. The validator refuses unknown statuses and refuses
 * promotion-shaped combinations (e.g. PRODUCTION APPROVED without a filled
 * human review) — the schema itself cannot lie.
 */

import { LANE_ORDER, LANE_CONTRACT_VERSION, currentLaneContractStamp } from "../lane-contracts";

export const EVIDENCE_STATUSES = [
  "NOT STARTED",
  "IN PROGRESS",
  "BLOCKED",
  "FALLBACK RENDERED",
  "RENDERED",
  "MACHINE VERIFIED",
  "AGENT INSPECTED",
  "HUMAN REVIEWED",
  "PRODUCTION APPROVED",
] as const;

export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export type EvidenceLane = (typeof LANE_ORDER)[number];

export interface TechnicalQcCheck {
  id: string;
  passed: boolean;
  detail: string;
}

export interface EvidenceReceipt {
  schema: "p6-evidence-receipt/1";
  lane: EvidenceLane;
  laneContractVersion: number;
  laneContractStamp: string;
  planFingerprint: string | null;
  /** The commit the sample was rendered at — the receipt-vs-reality anchor. */
  renderedAtCommit: string;
  plannerRevision: string;
  rendererRevision: string;
  productionBrief: {
    title: string;
    subject: string;
    objective: string;
    durationTargetSec: number | null;
  };
  /** Where every visual asset came from (library ids, generated-card ids, uploads). */
  assetProvenance: string[];
  providerUsage: {
    /** Capabilities the intended workflow would use (e.g. ["tts","llm"]). */
    requested: string[];
    /** Capabilities actually exercised (empty for the zero-AI path). */
    used: string[];
    costStatus: "no-cost-deterministic" | "provider-cost-incurred" | "blocked-no-key";
  };
  /**
   * Every declared degradation, per dimension. A fallback render is honest
   * only when it is DECLARED here — silent fallbacks are the forbidden shape.
   */
  fallbackDeclarations: Array<{
    dimension: string;
    intended: string;
    actual: string;
    reason: string;
  }>;
  output: {
    path: string;
    durationMs: number;
    width: number;
    height: number;
    aspect: string;
    /** The lane's DECLARED frame rate — never a universal 30. */
    fps: number;
    videoCodec: string;
    audioCodec: string | null;
    sha256: string;
  } | null;
  technicalQc: {
    status: EvidenceStatus;
    checks: TechnicalQcCheck[];
    reportPath: string | null;
  } | null;
  laneQc: {
    status: EvidenceStatus;
    summary: string;
    receiptPath: string | null;
  } | null;
  parity: {
    status: EvidenceStatus;
    method: string | null;
    receiptPath: string | null;
  } | null;
  agentInspection: {
    status: EvidenceStatus;
    findings: string[];
    framesDir: string | null;
  } | null;
  humanReview: {
    status: EvidenceStatus;
    checklistRef: string | null;
    reviewer: string | null;
    verdicts: Record<string, string> | null;
  } | null;
  remainingLimitations: string[];
}

export interface EvidenceReceiptInput {
  lane: EvidenceLane;
  renderedAtCommit: string;
  plannerRevision: string;
  rendererRevision: string;
  productionBrief: EvidenceReceipt["productionBrief"];
  assetProvenance: string[];
  providerUsage: EvidenceReceipt["providerUsage"];
  fallbackDeclarations?: EvidenceReceipt["fallbackDeclarations"];
  planFingerprint?: string | null;
  output?: EvidenceReceipt["output"];
  technicalQc?: EvidenceReceipt["technicalQc"];
  laneQc?: EvidenceReceipt["laneQc"];
  parity?: EvidenceReceipt["parity"];
  agentInspection?: EvidenceReceipt["agentInspection"];
  humanReview?: EvidenceReceipt["humanReview"];
  remainingLimitations?: string[];
}

/** The fail-closed constructor: stamps the CURRENT lane contract, refuses unknown lanes/statuses. */
export function buildEvidenceReceipt(input: EvidenceReceiptInput): EvidenceReceipt {
  const candidate: EvidenceReceipt = {
    ...(input as unknown as EvidenceReceipt),
    schema: "p6-evidence-receipt/1",
    laneContractVersion: LANE_CONTRACT_VERSION,
    laneContractStamp: currentLaneContractStamp().fingerprint,
    fallbackDeclarations: input.fallbackDeclarations ?? [],
    planFingerprint: input.planFingerprint ?? null,
    output: input.output ?? null,
    technicalQc: input.technicalQc ?? null,
    laneQc: input.laneQc ?? null,
    parity: input.parity ?? null,
    agentInspection: input.agentInspection ?? null,
    humanReview: input.humanReview ?? null,
    remainingLimitations: input.remainingLimitations ?? [],
  };
  const refused = validateEvidenceReceipt(candidate);
  if (refused !== null) throw new Error(`evidence-receipt: ${refused}`);
  return candidate;
}

/**
 * The fail-closed validator. Returns the refusal reason (string) or null when
 * the receipt is honest-shaped. The promotion laws:
 *  - an unknown lane or status is refused;
 *  - a rendered output requires the full measured container block;
 *  - a requested-but-unexercised provider capability without a fallback
 *    declaration is refused (a silent fallback is the forbidden shape);
 *  - HUMAN REVIEWED without a reviewer name is refused;
 *  - PRODUCTION APPROVED / HUMAN REVIEWED without recorded verdicts and a
 *    checklist reference is refused — the schema cannot record a human
 *    approval nobody recorded.
 */
export function validateEvidenceReceipt(r: EvidenceReceipt): string | null {
  if (r.schema !== "p6-evidence-receipt/1") return `unknown schema ${String((r as { schema?: unknown }).schema)}`;
  if (!(LANE_ORDER as readonly string[]).includes(r.lane)) return `unknown lane "${String(r.lane)}"`;
  for (const [sectionName, section] of [
    ["technicalQc", r.technicalQc],
    ["laneQc", r.laneQc],
    ["parity", r.parity],
    ["agentInspection", r.agentInspection],
    ["humanReview", r.humanReview],
  ] as const) {
    if (section !== null && !(EVIDENCE_STATUSES as readonly string[]).includes(section.status)) {
      return `${sectionName}: unknown status "${String(section.status)}" — the vocabulary is ${EVIDENCE_STATUSES.join(" / ")}`;
    }
  }
  if (r.output !== null) {
    const o = r.output;
    if (!o.path || o.durationMs <= 0 || o.width <= 0 || o.height <= 0 || o.fps <= 0 || !o.videoCodec || !o.sha256) {
      return "output: a rendered sample requires path, duration, dimensions, fps, video codec and sha256";
    }
  }
  for (const f of r.fallbackDeclarations) {
    if (!f.dimension || !f.intended || !f.actual || !f.reason) {
      return "fallbackDeclarations: every declaration requires dimension, intended, actual and reason";
    }
  }
  const unexercised = r.providerUsage.requested.filter((cap) => !r.providerUsage.used.includes(cap));
  if (unexercised.length > 0 && r.fallbackDeclarations.length === 0) {
    return `providerUsage: requested [${unexercised.join(", ")}] not exercised with NO fallback declaration — a silent fallback is the forbidden shape`;
  }
  if (r.humanReview?.status === "HUMAN REVIEWED" && !r.humanReview.reviewer) {
    return "humanReview: HUMAN REVIEWED requires the reviewer's name";
  }
  if (r.humanReview?.status === "PRODUCTION APPROVED" || r.humanReview?.status === "HUMAN REVIEWED") {
    if (!r.humanReview.verdicts || Object.keys(r.humanReview.verdicts).length === 0) {
      return `humanReview: ${r.humanReview.status} requires the recorded checklist verdicts`;
    }
    if (!r.humanReview.checklistRef) {
      return `humanReview: ${r.humanReview.status} requires a checklist reference`;
    }
  }
  return null;
}

/**
 * The overall honest status of a receipt (the scoreboard's input).
 *
 * The law is CLIMB-WITH-CAPS, not weakest-average: the overall is the
 * highest rung the sample genuinely ACHIEVED, gated so no claim outruns its
 * evidence:
 *  - any BLOCKED dimension pins the whole receipt at BLOCKED;
 *  - an unfilled section (NOT STARTED / IN PROGRESS) is the absence of a
 *    claim, not negative evidence — but an unfilled human review caps the
 *    ceiling at AGENT INSPECTED;
 *  - a missing or not-yet-machine-verified technical QC caps below
 *    MACHINE VERIFIED;
 *  - DECLARED fallbacks cap at HUMAN REVIEWED — a fallback render is
 *    evidence the degradation path works, never that the intended
 *    provider-backed capability is production-approved (the P6 law).
 */
export function evidenceOverallStatus(r: EvidenceReceipt): EvidenceStatus {
  const sections = [r.technicalQc, r.laneQc, r.parity, r.agentInspection, r.humanReview];
  if (sections.some((s) => s?.status === "BLOCKED")) return "BLOCKED";
  let overall: EvidenceStatus = "NOT STARTED";
  if (r.output?.sha256 && r.output.durationMs > 0) overall = "RENDERED";
  if (r.technicalQc?.status === "MACHINE VERIFIED") overall = "MACHINE VERIFIED";
  if (r.agentInspection?.status === "AGENT INSPECTED") overall = "AGENT INSPECTED";
  if (r.humanReview?.status === "HUMAN REVIEWED") overall = "HUMAN REVIEWED";
  if (r.humanReview?.status === "PRODUCTION APPROVED") overall = "PRODUCTION APPROVED";
  // The caps — promotion is never inferred past an unfilled gate.
  if (overall === "PRODUCTION APPROVED" && r.fallbackDeclarations.length > 0) {
    return "HUMAN REVIEWED";
  }
  const reviewUnfilled =
    !r.humanReview || r.humanReview.status === "NOT STARTED" || r.humanReview.status === "IN PROGRESS";
  if (reviewUnfilled && (overall === "HUMAN REVIEWED" || overall === "PRODUCTION APPROVED")) {
    return "AGENT INSPECTED";
  }
  const techQcUnverified =
    !r.technicalQc ||
    ["NOT STARTED", "IN PROGRESS", "RENDERED", "FALLBACK RENDERED"].includes(r.technicalQc.status);
  if (
    techQcUnverified &&
    (overall === "MACHINE VERIFIED" || overall === "AGENT INSPECTED" || overall === "HUMAN REVIEWED" || overall === "PRODUCTION APPROVED")
  ) {
    return "RENDERED";
  }
  return overall;
}
