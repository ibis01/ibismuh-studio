// The 2026-12 review's ticket 7 — the canonical media/rights ledger writers.
//
// LAW: the ledger row (MediaAsset) + the accepted-placement record
// (SceneMediaDecision) are the LEGAL provenance source; the Scene JSON
// (Video.scenes' StockRef) stays the compatibility projection the render
// lanes read. Record-first: these writers land WITH the placement (called
// from fetchForScene the moment a clip is verified + accepted), never
// back-invented from the JSON afterward. Backfill of pre-ledger rows uses
// `legacy-imported` provenance + `unreviewed` rights — never invented
// evidence.
//
// NEVER-BLOCKING: a ledger failure must never break the stock run (the
// projection is the render source of truth today) — every writer is
// best-effort, failures log and return null. The unit battery pins the
// mapping, the upsert identity, and the tenant-cascade shape against the
// real database.
//
// TENANCY: callers pass organizationId explicitly (resolved from the video
// row — the review's explicit-parameter law for non-request-scope paths);
// every query carries the org too, so the writes are correct even before a
// tenant ctx is entered. Both models are registered in ORG_SCOPED_MODELS and
// the s127 composite FK makes a cross-tenant child unrepresentable.

import { db } from "./tenant-db";
import { log } from "./log";
import type { StockRef, StockVerification } from "./types";

const ledgerLog = log.child({ mod: "media-ledger" });

/** The canonical license-text URL per stock provider (the badge's href). */
const STOCK_LICENSE_URLS: Record<StockRef["source"], string> = {
  pexels: "https://www.pexels.com/license/",
  pixabay: "https://pixabay.com/service/license-summary/",
};

export interface RecordStockAssetOpts {
  organizationId: string;
  videoId: string;
  sceneIndex: number;
  sceneId?: string | null;
  ref: StockRef;
  /** The driver key the clip lives under (`<videoId>/stock-XX.mp4`). */
  storageKey: string;
  /** sha256 of the downloaded bytes (tamper evidence + dedupe); null when unmeasured. */
  contentHash?: string | null;
  bytes?: number;
  /** The queries this acquisition rode (the request snapshot). */
  queries?: string[];
  /** The ranked top-N the decision was made from (JSON, already capped). */
  candidateJson?: string | null;
  /** Why the prior placement was replaced (null = a first placement). */
  replacementReason?: string | null;
  /** Who accepted: "stock-run" today, a userId for human picks. */
  actor?: string;
}

/** The ledger boundary's license law: a ref without a license label records
 *  NOTHING (the projection may exist; the ledger simply stays honest). */
export function stockLicenseUrl(source: StockRef["source"]): string {
  return STOCK_LICENSE_URLS[source] ?? null;
}

/**
 * Record (or refresh) the MediaAsset for an accepted stock clip, then append
 * the SceneMediaDecision. Returns the asset id — or null when suppressed
 * (no license label) or on failure (logged, never thrown).
 */
export async function recordStockAssetAndDecision(
  opts: RecordStockAssetOpts
): Promise<string | null> {
  try {
    const licenseLabel = (opts.ref.license ?? "").trim();
    if (!licenseLabel) {
      ledgerLog.warn("stock ref without a license label — no ledger row (the law)", {
        videoId: opts.videoId,
        sceneIndex: opts.sceneIndex,
        source: opts.ref.source,
      });
      return null;
    }

    const verification = opts.ref.verification as StockVerification | undefined;
    const attributionText = opts.ref.credit || null;

    // Identity: (org, videoId, provider, providerAssetId) when the provider
    // id exists; legacy refs without one fall back to the storage key.
    const existing = opts.ref.providerId
      ? await db.mediaAsset.findFirst({
          where: {
            organizationId: opts.organizationId,
            videoId: opts.videoId,
            provider: opts.ref.source,
            providerAssetId: opts.ref.providerId,
          },
          select: { id: true },
        })
      : await db.mediaAsset.findFirst({
          where: {
            organizationId: opts.organizationId,
            videoId: opts.videoId,
            storageKey: opts.storageKey,
            kind: "video",
          },
          select: { id: true },
        });

    const data = {
      kind: "video",
      sourceKind: "stock",
      provider: opts.ref.source,
      providerAssetId: opts.ref.providerId ?? null,
      sourcePageUrl: opts.ref.pageUrl || null,
      storageKey: opts.storageKey,
      contentHash: opts.contentHash ?? null,
      bytes: opts.bytes ?? 0,
      width: opts.ref.width ?? null,
      height: opts.ref.height ?? null,
      durationMs: Math.round((opts.ref.durationSec ?? 0) * 1000) || null,
      licenseLabel,
      licenseUrl: stockLicenseUrl(opts.ref.source),
      attributionRequired: false, // both current providers: attribution appreciated, not required — the credit line is still recorded
      attributionText,
      retrievedAt: new Date(),
      verificationStatus: verification ? verification.verdict : null,
      verificationJson: verification ? JSON.stringify(verification) : null,
      requestJson: opts.queries?.length ? JSON.stringify({ queries: opts.queries }) : null,
      rightsStatus: "unreviewed", // the honest default — review §7: never a generic green badge
    };

    let assetId: string;
    if (existing) {
      await db.mediaAsset.update({ where: { id: existing.id }, data });
      assetId = existing.id;
    } else {
      const created = await db.mediaAsset.create({
        data: { ...data, organizationId: opts.organizationId, videoId: opts.videoId },
        select: { id: true },
      });
      assetId = created.id;
    }

    // The append-only decision — a replacement history survives re-searches.
    await db.sceneMediaDecision.create({
      data: {
        organizationId: opts.organizationId,
        videoId: opts.videoId,
        sceneId: opts.sceneId ?? null,
        sceneIndex: opts.sceneIndex,
        status: "selected",
        assetId,
        candidateJson: opts.candidateJson ?? null,
        replacementReason: opts.replacementReason ?? null,
        actor: opts.actor ?? "stock-run",
        lockState: "unlocked",
      },
    });

    return assetId;
  } catch (err) {
    ledgerLog.warn("media ledger write failed (best-effort, the projection is unaffected)", {
      videoId: opts.videoId,
      sceneIndex: opts.sceneIndex,
      err: err instanceof Error ? err.message : err,
    });
    return null;
  }
}

/** The review §7 vocabulary, enforced at the one gate that flips it. */
export const MEDIA_RIGHTS_STATUSES = [
  "unreviewed",
  "provider-licensed",
  "attribution-required",
  "restricted",
  "rejected",
  "approved",
] as const;

/**
 * A rights review flips the state (a human actor, a timestamp, no silent
 * transitions). Unknown statuses are refused — the state machine is not a
 * free-text column.
 */
export async function reviewMediaAssetRights(opts: {
  assetId: string;
  organizationId: string;
  rightsStatus: (typeof MEDIA_RIGHTS_STATUSES)[number];
  reviewedBy: string;
}): Promise<boolean> {
  if (!MEDIA_RIGHTS_STATUSES.includes(opts.rightsStatus)) return false;
  try {
    await db.mediaAsset.updateMany({
      where: { id: opts.assetId, organizationId: opts.organizationId },
      data: {
        rightsStatus: opts.rightsStatus,
        rightsReviewedBy: opts.reviewedBy,
        rightsReviewedAt: new Date(),
      },
    });
    return true;
  } catch (err) {
    ledgerLog.warn("rights review write failed", {
      assetId: opts.assetId,
      err: err instanceof Error ? err.message : err,
    });
    return false;
  }
}
