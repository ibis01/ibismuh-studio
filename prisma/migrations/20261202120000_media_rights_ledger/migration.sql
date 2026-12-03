-- The 2026-12 review's ticket 7 — the canonical media/rights ledger.
--
-- MediaAsset     — one immutable provenance + rights record per acquired
--                  asset (stock first; generated/uploaded/builtin lanes land
--                  as they are wired). Scene JSON stays the compatibility
--                  projection; this ledger is the legal provenance source.
-- SceneMediaDecision — the append-only accepted-placement record (candidate,
--                  selected asset, replacement reason, actor, lock state),
--                  referencing the asset via the s127 composite (id,
--                  organizationId) so the DATABASE rejects cross-tenant
--                  children.
--
-- REPLAY SAFETY (the drift-guard law): both tables are NEW — every artifact
-- (columns, PKs, FKs, indexes) ships inside CREATE TABLE IF NOT EXISTS /
-- CREATE INDEX IF NOT EXISTS, so a replay against any db-push'd schema is a
-- no-op. No baseline sentinel is required: the non-replayable DDL classes
-- (bare CREATE TABLE, ALTER ADD COLUMN/CONSTRAINT) cannot match this file.

CREATE TABLE IF NOT EXISTS "MediaAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT,
    "sceneId" TEXT,
    "sceneIndex" INTEGER,
    "kind" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "provider" TEXT,
    "providerAssetId" TEXT,
    "sourcePageUrl" TEXT,
    "storageKey" TEXT,
    "contentHash" TEXT,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "licenseLabel" TEXT NOT NULL,
    "licenseUrl" TEXT,
    "licenseVersion" TEXT,
    "providerTermsVersion" TEXT,
    "termsSnapshotJson" TEXT,
    "attributionRequired" BOOLEAN NOT NULL DEFAULT false,
    "attributionText" TEXT,
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rightsStatus" TEXT NOT NULL DEFAULT 'unreviewed',
    "rightsReviewedBy" TEXT,
    "rightsReviewedAt" TIMESTAMP(3),
    "verificationStatus" TEXT,
    "verificationJson" TEXT,
    "requestJson" TEXT,
    "responseJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MediaAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "MediaAsset_organizationId_kind_idx" ON "MediaAsset"("organizationId", "kind");

CREATE INDEX IF NOT EXISTS "MediaAsset_organizationId_rightsStatus_idx" ON "MediaAsset"("organizationId", "rightsStatus");

CREATE INDEX IF NOT EXISTS "MediaAsset_videoId_idx" ON "MediaAsset"("videoId");

CREATE INDEX IF NOT EXISTS "MediaAsset_provider_providerAssetId_idx" ON "MediaAsset"("provider", "providerAssetId");

CREATE UNIQUE INDEX IF NOT EXISTS "MediaAsset_id_organizationId_key" ON "MediaAsset"("id", "organizationId");

CREATE UNIQUE INDEX IF NOT EXISTS "MediaAsset_organizationId_videoId_provider_providerAssetId_key" ON "MediaAsset"("organizationId", "videoId", "provider", "providerAssetId");

CREATE TABLE IF NOT EXISTS "SceneMediaDecision" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "sceneId" TEXT,
    "sceneIndex" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'selected',
    "assetId" TEXT NOT NULL,
    "candidateJson" TEXT,
    "replacementReason" TEXT,
    "actor" TEXT,
    "lockState" TEXT NOT NULL DEFAULT 'unlocked',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SceneMediaDecision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SceneMediaDecision_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SceneMediaDecision_assetId_organizationId_fkey" FOREIGN KEY ("assetId", "organizationId") REFERENCES "MediaAsset"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "SceneMediaDecision_videoId_sceneIndex_idx" ON "SceneMediaDecision"("videoId", "sceneIndex");

CREATE INDEX IF NOT EXISTS "SceneMediaDecision_organizationId_status_idx" ON "SceneMediaDecision"("organizationId", "status");
