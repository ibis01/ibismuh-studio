// Unlimited-SVG reconstruction lane — THE QUEUE JOB (master prompt §6, the
// asynchronous execution body). Runs ONLY in the worker process (the queue
// handler registry); the web route merely enqueues — model-adjacent work
// never touches the request path (master prompt §3.7/§3.8).
//
// Failure laws:
//   • provider unconfigured/dead ⇒ readable failed job (ProviderUnavailableError);
//     nothing else in the product changes — approved assets keep rendering.
//   • a REJECTED CANDIDATE (wall refusal, truncation, normalization failure)
//     is a VALID outcome: the job completes, the receipt records the reason,
//     the raw output (when one exists) stays stored for audit (§6.2).
import { db } from "@/lib/ibismuh/tenant-db";
import { get, put } from "@/lib/ibismuh/storage";
import { setJobProgress } from "@/lib/ibismuh/jobs";
import { loadLibrary } from "../assets";
import { listVideoUploads } from "../asset-store";
import { sniffRasterImage } from "../upload";
import { resolveReconstructionProvider } from "./unlimited-svg-provider";
import { runReconstructionPipeline } from "./pipeline";
import { reconstructionPaths, type ReconstructionOptions } from "./contract";
import { patchCandidateIndexEntry } from "./index";
import { parseReceipt, serializeReceipt } from "./receipts";

export interface ReconstructionJobPayload {
  candidateId: string;
  sourceKey: string;
  mime: string;
  options?: ReconstructionOptions;
  requestedBy?: string;
}

/** Tolerant payload parse (the queue's own law: older payloads default safe,
 *  never silent). */
export function parseReconstructionPayload(payload: unknown): ReconstructionJobPayload {
  const p = (payload ?? {}) as Partial<ReconstructionJobPayload>;
  if (typeof p.candidateId !== "string" || p.candidateId.length === 0) {
    throw new Error("the reconstruction job payload carries no candidateId");
  }
  return {
    candidateId: p.candidateId,
    sourceKey: typeof p.sourceKey === "string" ? p.sourceKey : reconstructionPaths("", p.candidateId).source,
    mime: p.mime === "image/jpeg" || p.mime === "image/webp" ? p.mime : "image/png",
    options: p.options,
    requestedBy: p.requestedBy,
  };
}

export async function runReconstructionJob(videoId: string, payload: ReconstructionJobPayload): Promise<void> {
  // The index entry rides the whole job: a failure that escapes this
  // function (queue-visible error) still leaves a readable "failed" entry
  // instead of a forever-"running" ghost.
  try {
    await runReconstructionJobBody(videoId, payload);
  } catch (err) {
    await patchCandidateIndexEntry(videoId, payload.candidateId, {
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    }).catch(() => undefined);
    throw err;
  }
}

async function runReconstructionJobBody(videoId: string, payload: ReconstructionJobPayload): Promise<void> {
  // 0 — availability first (fail clearly BEFORE any work; the route already
  // pre-flighted, but the worker re-checks: config can change between
  // enqueue and claim).
  const provider = resolveReconstructionProvider();
  if (!provider) {
    throw new Error(
      "the reconstruction worker is not configured (IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT is unset) — new reconstruction jobs fail until it is; approved assets keep rendering"
    );
  }

  const video = await db.video.findUnique({ where: { id: videoId } });
  if (!video) throw new Error(`video ${videoId} vanished before reconstruction started`);

  // 1 — the reference image (already through the route's transport walls).
  const image = await get(payload.sourceKey);
  if (sniffRasterImage(image) === null) {
    throw new Error("the stored reference is neither PNG, JPEG nor WebP (magic-byte check)");
  }

  // 2 — the id-collision set: built-ins + this video's uploads (approved
  // candidates ARE uploads — one asset universe, the one-merge law).
  const reserved = new Set(loadLibrary().assets.keys());
  for (const row of await listVideoUploads(videoId)) reserved.add(row.assetId);

  setJobProgress(videoId, "reconstruction", 1, 4, "preprocessing the reference");
  await patchCandidateIndexEntry(videoId, payload.candidateId, { status: "running" }).catch(() => undefined);
  const outcome = await runReconstructionPipeline({
    candidateId: payload.candidateId,
    input: { image, mime: payload.mime === "image/jpeg" || payload.mime === "image/webp" ? payload.mime : "image/png" },
    provider,
    options: payload.options ?? {},
    reservedIds: reserved,
  });

  // 3 — persist the representations (§6.2: four separate lives).
  const paths = reconstructionPaths(videoId, payload.candidateId);
  setJobProgress(videoId, "reconstruction", 3, 4, "persisting the candidate");
  if (outcome.rawSvg !== null) {
    await put(paths.raw, Buffer.from(outcome.rawSvg, "utf8"));
  }
  if (outcome.ok) {
    await put(paths.candidate, Buffer.from(outcome.normalizedDocument, "utf8"));
    await put(paths.manifest, Buffer.from(JSON.stringify(outcome.manifest, null, 2), "utf8"));
  }
  await put(paths.receipt, Buffer.from(outcome.receiptJson, "utf8"));
  await patchCandidateIndexEntry(videoId, payload.candidateId, {
    status: outcome.ok ? "completed" : "failed",
    ...(outcome.ok ? {} : { error: parseReceipt(outcome.receiptJson)?.rejected?.reason ?? "the candidate was rejected" }),
  }).catch(() => undefined);

  // 4 — the activity record (provenance the studio surfaces).
  const parsed = parseReceipt(outcome.receiptJson);
  const summary = outcome.ok
    ? `Whiteboard reconstruction candidate "${payload.candidateId}" normalized — ${outcome.compiledOrder.length} compiled elements, ${outcome.receipt.census.unsupported.total} unsupported features named, awaiting author review`
    : `Whiteboard reconstruction candidate "${payload.candidateId}" rejected — ${parsed?.rejected?.reason ?? "unknown"} (receipt + raw output retained)`;
  await db.activity.create({
    data: {
      organizationId: video.organizationId,
      videoId,
      stage: "whiteboard",
      message: summary,
    },
  });
}

/** Approve/reject receipt update (the approval route's persistence seam).
 *  The wall runs AGAIN at approval (defense in depth); this helper only
 *  records the lifecycle decision on the receipt. */
export async function readCandidateReceipt(receiptKey: string) {
  const buf = await get(receiptKey);
  return parseReceipt(buf.toString("utf8"));
}

export function approveReceiptJson(receiptJson: string, by: string, at: string, revision?: { hidden: string[]; reversed: string[] } | null): string | null {
  const receipt = parseReceipt(receiptJson);
  if (!receipt) return null;
  receipt.status = "approved";
  receipt.approved = { by, at };
  receipt.timestamps.approvedAt = at;
  receipt.manifest.drawOrderConfidence = "author-approved";
  // WB-RECON M7 — the author's revision rides the receipt's provenance chain
  // (what was edited is recorded beside what was approved).
  receipt.revision = revision ?? null;
  return serializeReceipt(receipt);
}

export function rejectReceiptJson(receiptJson: string, by: string, at: string, note?: string): string | null {
  const receipt = parseReceipt(receiptJson);
  if (!receipt) return null;
  receipt.status = "rejected";
  receipt.rejected = { reason: `author rejected${note ? ` — ${note}` : ""}`, errors: [] };
  receipt.approved = null;
  receipt.timestamps.completedAt = at;
  return serializeReceipt(receipt);
}
