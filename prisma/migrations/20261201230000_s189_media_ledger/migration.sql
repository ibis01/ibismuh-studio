-- S189 — the canonical media/provenance ledger (the 2026-12-01 remote
-- review, Phase 2) + the scene media decision trail (Phase 3's audit
-- foundation).
--
-- MediaAsset: one row per ADMITTED storage object per (org, video). The
-- Scene.stock / Scene.stockImage JSON stays the render-time contract; the
-- row is the rights-and-provenance record the contract points at
-- (StockRef.assetId). Identity is (provider, providerAssetId, sourcePageUrl)
-- plus the admitted bytes under storageKey, sha256-hashed at admission —
-- never an expiring CDN URL. A refetch that replaces the bytes UPDATES the
-- row in place (the unique key below), so the ledger always describes the
-- bytes actually on disk; the decision trail carries the history.
--
-- SceneMediaDecision: one append-only row per accept/replace/lock/clear,
-- actor-recorded ("auto" for the acquisition pipeline, a user id for
-- humans), with the ranked candidate snapshot at decision time.
--
-- House law: JSON payloads are TEXT (SQLite + Postgres behave identically).
--
-- Additive: two new tables + FKs, no backfill — the backfill of EXISTING
-- Scene.stock refs is a separate operator script
-- (scripts/backfill-media-ledger.mts) so the migration never touches the
-- storage layer.

CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT,
    "sceneId" TEXT,
    "sceneIndex" INTEGER,
    "kind" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL DEFAULT 'stock',
    "provider" TEXT,
    "providerAssetId" TEXT,
    "sourcePageUrl" TEXT,
    "storageKey" TEXT NOT NULL,
    "contentHash" TEXT,
    "bytes" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "fps" INTEGER,
    "durationSec" DOUBLE PRECISION,
    "queryUsed" TEXT,
    "matchedQueriesJson" TEXT,
    "authorName" TEXT,
    "licenseLabel" TEXT,
    "licenseUrl" TEXT,
    "licenseVersion" TEXT,
    "attributionRequired" BOOLEAN NOT NULL DEFAULT false,
    "attributionText" TEXT,
    "providerTermsVersion" TEXT,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rightsStatus" TEXT NOT NULL DEFAULT 'unreviewed',
    "verificationStatus" TEXT NOT NULL DEFAULT 'unverified',
    "verificationJson" TEXT,
    "provenanceJson" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- One ledger row per admitted object: a replaced download updates in place.
CREATE UNIQUE INDEX "MediaAsset_organizationId_videoId_storageKey_key" ON "MediaAsset"("organizationId", "videoId", "storageKey");

-- The provider-identity lookup (a later terms/API change cannot erase what
-- was known at acquisition) + the per-video and rights-status scans.
CREATE INDEX "MediaAsset_organizationId_provider_providerAssetId_idx" ON "MediaAsset"("organizationId", "provider", "providerAssetId");
CREATE INDEX "MediaAsset_videoId_idx" ON "MediaAsset"("videoId");
CREATE INDEX "MediaAsset_rightsStatus_idx" ON "MediaAsset"("rightsStatus");
CREATE INDEX "MediaAsset_organizationId_idx" ON "MediaAsset"("organizationId");

-- The export manifest gate scan: rejected rights must stop the export.
CREATE INDEX "MediaAsset_videoId_rightsStatus_idx" ON "MediaAsset"("videoId", "rightsStatus");

CREATE TABLE "SceneMediaDecision" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "sceneId" TEXT,
    "sceneIndex" INTEGER NOT NULL,
    "assetId" TEXT,
    "decision" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'auto',
    "auto" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "candidatesJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SceneMediaDecision_pkey" PRIMARY KEY ("id")
);

-- The per-scene trail reads + the audit scans.
CREATE INDEX "SceneMediaDecision_videoId_sceneIndex_idx" ON "SceneMediaDecision"("videoId", "sceneIndex");
CREATE INDEX "SceneMediaDecision_organizationId_createdAt_idx" ON "SceneMediaDecision"("organizationId", "createdAt");
CREATE INDEX "SceneMediaDecision_organizationId_idx" ON "SceneMediaDecision"("organizationId");

-- The ledger dies with its org; a video's admission history dies with the
-- video (the storage sweep removes the objects the rows describe). A
-- decision keeps its row when its asset row is deleted (SetNull — the trail
-- outlives the artifact).
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SceneMediaDecision" ADD CONSTRAINT "SceneMediaDecision_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SceneMediaDecision" ADD CONSTRAINT "SceneMediaDecision_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SceneMediaDecision" ADD CONSTRAINT "SceneMediaDecision_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
