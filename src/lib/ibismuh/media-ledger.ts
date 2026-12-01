// S189 — THE CANONICAL MEDIA/PROVENANCE LEDGER (the 2026-12-01 remote
// review, Phase 2) and the rights-manifest builder (Phase 5's export gate).
//
// The LAW the review wrote down, made code:
//   * Record-first: acquisition admits a MediaAsset ROW before the
//     Scene.stock JSON projection exists (the JSON ref carries the row's
//     id as assetId). The row is who-supplied-it / where-it-came-from /
//     which-license / which-bytes / which-scene / who-approved — answerable
//     for every selected asset, forever.
//   * Never a CDN URL as identity: identity is (provider, providerAssetId,
//     sourcePageUrl) + the admitted bytes under storageKey, sha256-hashed at
//     admission. The provider response facts ride provenanceJson so a later
//     terms/API change cannot erase what was known at acquisition.
//   * Fail-open, RECORDED: a ledger write that breaks never fails the
//     acquisition (the scene still gets its clip) — it logs loudly and the
//     ref simply carries no assetId (the backfill can repair it later).
//     The EXPORT gate is the opposite: an asset explicitly marked
//     rightsStatus "rejected" FAILS the export (fail-closed on an explicit
//     human/policy rejection; legacy scene-json refs are recorded as
//     provenance "scene-json", never marketed as ledger-backed).
//   * The product copy law: the manifest says "source and license recorded"
//     — never a blanket "commercially safe" guarantee (trademarks,
//     recognizable people, and other third-party rights may still apply).
//
// The decision trail (SceneMediaDecision) lands with the ledger it audits:
// every admission writes one "accepted" row (actor "auto") carrying the
// ranked candidate snapshot at decision time — Phase 3's lock/replace UI
// appends to the same table later.

import { db } from "./tenant-db";
import { currentCtx } from "./tenant";
import { log } from "./log";
import type { Scene, StockImageRef, StockRef } from "./types";

const ledgerLog = log.child({ mod: "media-ledger" });

// ---------------------------------------------------------------------------
// The provider license records — the canonical facts per adapter, kept HERE
// (not per call site) so the acquisition, the backfill and the manifest read
// one truth. version is deliberately null: we record the license PAGE (the
// stable canonical URL) and never invent a version number we did not read.
// ---------------------------------------------------------------------------

interface StockLicenseRecord {
  licenseLabel: string;
  licenseUrl: string;
  attributionRequired: boolean;
  /** The provider's own API/terms documentation URL (provenance). */
  termsDocUrl: string;
}

const STOCK_LICENSE_RECORDS: Record<string, StockLicenseRecord> = {
  pexels: {
    licenseLabel: "Pexels License",
    licenseUrl: "https://www.pexels.com/license/",
    attributionRequired: false,
    termsDocUrl: "https://www.pexels.com/api/documentation/",
  },
  pixabay: {
    licenseLabel: "Pixabay Content License",
    licenseUrl: "https://pixabay.com/service/license-summary/",
    attributionRequired: false,
    termsDocUrl: "https://pixabay.com/api/docs/",
  },
};

/** The canonical license record for a provider (null = unknown provider —
 *  the admission then stamps rightsStatus "unreviewed", visibly weaker). */
export function stockLicenseRecord(provider: string): StockLicenseRecord | null {
  return STOCK_LICENSE_RECORDS[provider] ?? null;
}

/**
 * Pure: best-effort provider asset id from a stock page URL — the page
 * slugs of both providers end in `-<numeric id>` (e.g. .../waves-815530/,
 * .../photos/<slug>-123456/). Used ONLY by the backfill for legacy refs that
 * predate StockRef.providerId; acquisition-time ids come from the adapter,
 * never from this parse.
 */
export function parseProviderIdFromPageUrl(url: string): string | null {
  const m = /-(\d+)\/?$/.exec((url ?? "").trim());
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------
// Admission — the record-first write (upsert + decision row).
// ---------------------------------------------------------------------------

export interface AdmitStockAssetInput {
  /** Explicit org (the backfill passes the video's own; acquisition resolves
   *  the request/worker ctx). Omitted + no ctx → "local". */
  organizationId?: string;
  videoId: string;
  sceneId?: string;
  sceneIndex: number;
  kind: "video" | "image";
  provider: string;
  providerAssetId: string;
  sourcePageUrl: string;
  storageKey: string;
  bytes?: number | null;
  sha256?: string | null;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
  queryUsed: string;
  matchedQueries: string[];
  authorName: string;
  /** The credit line used on the scene (also the attribution text). */
  attributionText: string;
  verification?: {
    verdict: "pass" | "unverified";
    record: unknown;
  } | null;
  /** The ranked top-candidates snapshot at decision time. */
  candidates?: { source: string; id: string; score: number; pageUrl: string }[];
  /** The acting user (null = the acquisition pipeline). */
  userId?: string | null;
  origin?: "acquisition" | "backfill";
  /** Backfill idempotence: an existing row is left untouched. */
  createOnly?: boolean;
}

/**
 * Admit ONE acquired asset into the ledger: upsert the MediaAsset row
 * (identity = org + video + storageKey) and append the decision row.
 * NEVER throws — a ledger outage must not fail the acquisition; it logs
 * and returns null (the ref simply carries no assetId).
 */
export async function admitStockAsset(input: AdmitStockAssetInput): Promise<string | null> {
  const organizationId =
    input.organizationId ?? currentCtx()?.organizationId ?? "local";
  const rec = stockLicenseRecord(input.provider);
  const verificationStatus = input.verification?.verdict === "pass" ? "passed" : "unverified";
  const provenanceJson = JSON.stringify({
    origin: input.origin ?? "acquisition",
    asOf: new Date().toISOString(),
    endpoint: rec?.termsDocUrl ?? null,
    docsUrl: rec?.termsDocUrl ?? null,
  });
  try {
    const row = await db.mediaAsset.upsert({
      where: {
        organizationId_videoId_storageKey: {
          organizationId,
          videoId: input.videoId,
          storageKey: input.storageKey,
        },
      },
      create: {
        organizationId,
        videoId: input.videoId,
        sceneId: input.sceneId ?? null,
        sceneIndex: input.sceneIndex,
        kind: input.kind,
        sourceKind: "stock",
        provider: input.provider,
        providerAssetId: input.providerAssetId || null,
        sourcePageUrl: input.sourcePageUrl || null,
        storageKey: input.storageKey,
        contentHash: input.sha256 ?? null,
        bytes: input.bytes ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
        durationSec: input.durationSec ?? null,
        queryUsed: input.queryUsed,
        matchedQueriesJson: JSON.stringify(input.matchedQueries),
        authorName: input.authorName,
        licenseLabel: rec?.licenseLabel ?? null,
        licenseUrl: rec?.licenseUrl ?? null,
        licenseVersion: null,
        attributionRequired: rec?.attributionRequired ?? false,
        attributionText: input.attributionText,
        providerTermsVersion: null,
        retrievedAt: new Date(),
        rightsStatus: rec ? "provider-licensed" : "unreviewed",
        verificationStatus,
        verificationJson: input.verification ? JSON.stringify(input.verification.record) : null,
        provenanceJson,
        createdBy: input.userId ?? "auto",
      },
      // A refetch that replaces the bytes updates the admission in place
      // (new hash, new rights snapshot) — the ledger always describes the
      // bytes actually on disk. Backfill runs never overwrite.
      update: input.createOnly
        ? {}
        : {
            sceneId: input.sceneId ?? null,
            sceneIndex: input.sceneIndex,
            contentHash: input.sha256 ?? null,
            bytes: input.bytes ?? null,
            width: input.width ?? null,
            height: input.height ?? null,
            durationSec: input.durationSec ?? null,
            queryUsed: input.queryUsed,
            matchedQueriesJson: JSON.stringify(input.matchedQueries),
            authorName: input.authorName,
            licenseLabel: rec?.licenseLabel ?? null,
            licenseUrl: rec?.licenseUrl ?? null,
            attributionRequired: rec?.attributionRequired ?? false,
            attributionText: input.attributionText,
            retrievedAt: new Date(),
            rightsStatus: rec ? "provider-licensed" : "unreviewed",
            verificationStatus,
            verificationJson: input.verification ? JSON.stringify(input.verification.record) : null,
            provenanceJson,
          },
    });

    await db.sceneMediaDecision.create({
      data: {
        organizationId,
        videoId: input.videoId,
        sceneId: input.sceneId ?? null,
        sceneIndex: input.sceneIndex,
        assetId: row.id,
        decision: "accepted",
        actor: input.userId ?? "auto",
        auto: !input.userId,
        reason: input.verification
          ? `acquisition accepted (${verificationStatus}): ${String((input.verification.record as { summary?: string })?.summary ?? "no summary")}`
          : "acquisition accepted",
        candidatesJson: input.candidates?.length ? JSON.stringify(input.candidates) : null,
      },
    });
    return row.id;
  } catch (err) {
    // Fail-open, RECORDED: the scene keeps its clip; the ledger gap is loud.
    ledgerLog.warn("media ledger admission failed (acquisition continues)", {
      video: input.videoId,
      scene: input.sceneIndex,
      storageKey: input.storageKey,
      err: err instanceof Error ? err.message : err,
    });
    return null;
  }
}

// ---------------------------------------------------------------------------
// The rights manifest — the export gate + the machine-readable bundle file.
// ---------------------------------------------------------------------------

export interface RightsManifestEntry {
  kind: string;
  sceneIndex?: number;
  provider: string | null;
  providerAssetId: string | null;
  sourcePageUrl: string | null;
  authorName: string | null;
  licenseLabel: string | null;
  licenseUrl: string | null;
  licenseVersion: string | null;
  attributionRequired: boolean;
  attributionText: string | null;
  retrievedAt: string | null;
  contentHash: string | null;
  bytes: number | null;
  storageKey: string;
  rightsStatus: string;
  verificationStatus: string;
  /** "ledger" = a MediaAsset row stands behind this entry; "scene-json" =
   *  a legacy pre-S189 ref (recorded honestly — never ledger-backed). */
  provenance: "ledger" | "scene-json";
}

export interface RightsManifestMusicEntry {
  name: string;
  licenseType: string;
  licenseCategory: string | null;
  licenseUrl: string | null;
  licenseVersion: string | null;
  sourceUrl: string | null;
  commercialUse: boolean;
  attributionRequired: boolean;
  attributionText: string | null;
  sourceProvider: string | null;
  fingerprint: string | null;
}

export interface RightsManifestResult {
  doc: Record<string, unknown>;
  /** Assets the export must REFUSE (an explicit human/policy rejection). */
  rejected: { sceneIndex: number; storageKey: string; rightsStatus: string }[];
  counts: { ledger: number; sceneJson: number; music: number };
}

/** The minimal MusicTrack shape the manifest needs (structurally typed). */
export interface ManifestMusicInput {
  name: string;
  licenseType: string;
  licenseCategory?: string | null;
  licenseUrl?: string | null;
  licenseVersion?: string | null;
  sourceUrl?: string | null;
  commercialUse?: boolean;
  attributionRequired?: boolean;
  attributionText?: string | null;
  sourceProvider?: string | null;
  fingerprint?: string | null;
}

/** Pure: the ledger-scene projection for ONE scene ref (used by the builder
 *  and the offline pins — the manifest entry shape must not drift). */
export function manifestEntryFromLedgerRow(
  row: {
    kind: string;
    sceneIndex?: number | null;
    provider: string | null;
    providerAssetId: string | null;
    sourcePageUrl: string | null;
    authorName: string | null;
    licenseLabel: string | null;
    licenseUrl: string | null;
    licenseVersion: string | null;
    attributionRequired: boolean;
    attributionText: string | null;
    retrievedAt: Date | null;
    contentHash: string | null;
    bytes: number | null;
    storageKey: string;
    rightsStatus: string;
    verificationStatus: string;
  }
): RightsManifestEntry {
  return {
    kind: row.kind,
    sceneIndex: row.sceneIndex ?? undefined,
    provider: row.provider,
    providerAssetId: row.providerAssetId,
    sourcePageUrl: row.sourcePageUrl,
    authorName: row.authorName,
    licenseLabel: row.licenseLabel,
    licenseUrl: row.licenseUrl,
    licenseVersion: row.licenseVersion,
    attributionRequired: row.attributionRequired,
    attributionText: row.attributionText,
    retrievedAt: row.retrievedAt ? row.retrievedAt.toISOString() : null,
    contentHash: row.contentHash,
    bytes: row.bytes,
    storageKey: row.storageKey,
    rightsStatus: row.rightsStatus,
    verificationStatus: row.verificationStatus,
    provenance: "ledger",
  };
}

/** Pure: the legacy-ref fallback projection (pre-S189 Scene.stock JSON). */
export function manifestEntryFromSceneRef(
  videoId: string,
  sceneIndex: number,
  ref: StockRef | StockImageRef
): RightsManifestEntry {
  const rec = stockLicenseRecord(ref.source);
  const providerAssetId = ref.providerId ?? parseProviderIdFromPageUrl(ref.pageUrl);
  const isVideo = "durationSec" in ref;
  return {
    kind: isVideo ? "video" : "image",
    sceneIndex,
    provider: ref.source,
    providerAssetId: providerAssetId ?? null,
    sourcePageUrl: ref.pageUrl ?? null,
    authorName: null, // the legacy ref carries only the composite credit line
    licenseLabel: ref.license ?? rec?.licenseLabel ?? null,
    licenseUrl: rec?.licenseUrl ?? null,
    licenseVersion: null,
    attributionRequired: rec?.attributionRequired ?? false,
    attributionText: ref.credit ?? null,
    retrievedAt: null, // unknown for legacy refs — recorded as unknown, never guessed
    contentHash: null,
    bytes: null,
    storageKey: `${videoId}/${ref.file}`,
    rightsStatus: rec ? "provider-licensed" : "unreviewed",
    verificationStatus: ref.verification?.verdict === "pass" ? "passed" : "unverified",
    provenance: "scene-json",
  };
}

/**
 * Pure: assemble the rights manifest DOC + the rejection list from the
 * video's scenes, its ledger rows, and the resolved music track. The DB only
 * fetches — this function decides. Export refuses ANY asset whose ledger
 * row carries rightsStatus "rejected" (an explicit human/policy rejection is
 * a fact, not a judgment to re-litigate at export time).
 */
export function buildRightsManifestDoc(input: {
  videoId: string;
  title?: string | null;
  scenes: Scene[];
  assetRows: Parameters<typeof manifestEntryFromLedgerRow>[0][];
  music?: ManifestMusicInput | null;
  exportedAt?: string;
}): RightsManifestResult {
  const byKey = new Map(input.assetRows.map((r) => [r.storageKey, r]));
  const stockVideo: RightsManifestEntry[] = [];
  const stockImages: RightsManifestEntry[] = [];
  const rejected: RightsManifestResult["rejected"] = [];

  for (const scene of input.scenes) {
    if (scene.stock) {
      const key = `${input.videoId}/${scene.stock.file}`;
      const row = byKey.get(key);
      if (row) {
        stockVideo.push(manifestEntryFromLedgerRow(row));
        if (row.rightsStatus === "rejected")
          rejected.push({ sceneIndex: scene.index, storageKey: key, rightsStatus: row.rightsStatus });
      } else {
        stockVideo.push(manifestEntryFromSceneRef(input.videoId, scene.index, scene.stock));
      }
    }
    if (scene.stockImage) {
      const key = `${input.videoId}/${scene.stockImage.file}`;
      const row = byKey.get(key);
      if (row) {
        stockImages.push(manifestEntryFromLedgerRow(row));
        if (row.rightsStatus === "rejected")
          rejected.push({ sceneIndex: scene.index, storageKey: key, rightsStatus: row.rightsStatus });
      } else {
        stockImages.push(manifestEntryFromSceneRef(input.videoId, scene.index, scene.stockImage));
      }
    }
  }

  const music: RightsManifestMusicEntry | null = input.music
    ? {
        name: input.music.name,
        licenseType: input.music.licenseType,
        licenseCategory: input.music.licenseCategory ?? null,
        licenseUrl: input.music.licenseUrl ?? null,
        licenseVersion: input.music.licenseVersion ?? null,
        sourceUrl: input.music.sourceUrl ?? null,
        commercialUse: input.music.commercialUse ?? true,
        attributionRequired: input.music.attributionRequired ?? false,
        attributionText: input.music.attributionText ?? null,
        sourceProvider: input.music.sourceProvider ?? null,
        fingerprint: input.music.fingerprint ?? null,
      }
    : null;

  const doc: Record<string, unknown> = {
    version: 1,
    videoId: input.videoId,
    title: input.title ?? null,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    note:
      "Source and license recorded per asset at acquisition time. This manifest records provenance — it is not a blanket legal guarantee. Provider licenses govern use; trademarks, recognizable people, and other third-party rights may still apply.",
    music,
    stockVideo,
    stockImages,
    counts: {
      ledger: stockVideo.filter((e) => e.provenance === "ledger").length +
        stockImages.filter((e) => e.provenance === "ledger").length,
      sceneJson: stockVideo.filter((e) => e.provenance === "scene-json").length +
        stockImages.filter((e) => e.provenance === "scene-json").length,
      music: music ? 1 : 0,
    },
  };

  return { doc, rejected, counts: doc.counts as RightsManifestResult["counts"] };
}
