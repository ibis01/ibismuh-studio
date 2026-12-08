-- R-12 (Phase 0 reconciliation) — the drift-reconciliation migration: the
-- declared schema and the migration chain become the SAME database.
--
-- RECEIPTS. The R-12 drift gate's first CI run (postgres job, run
-- #48108474115, head ce8c209) exited 2 — the deployed chain state and
-- prisma/schema.prisma disagreed. Reproduced locally on a fresh postgres 17
-- replay (init → 44 migrations → S60 self-heal) with the identical exit-2
-- diff; the SQL below is that exact diff (prisma migrate diff
-- --from-config-datasource --to-schema prisma/schema.prisma --script).
--
-- WHAT JOINED THE CHAIN. s127's own header promised this landing: "GUARDED:
-- the studio-lane tables are created by `prisma db push` (they postdate the
-- chain) ... when the lane's CREATE TABLEs join the chain they must be
-- created WITH these constraints." The studio family (StudioProject,
-- PlanRevision, AssetRecord, AudioReceiptRecord, RenderJob, QcReportRecord,
-- StudioEvent) and the review family (ReviewSession, ReviewArtifact,
-- ReviewerAssignment, ReviewScore, ReviewEvent, ReviewReceipt) plus
-- MusicDirectorPick, WebhookDeadLetter, TierRenderCounter arrive WITH the
-- composite tenant FKs (children → StudioProject(id, organizationId)) —
-- exactly s127's promise.
--
-- COLUMN ADDS. MusicTrack's media-rights ledger columns and VoiceProfile's
-- consent columns postdate the chain the same way (db-push era).
--
-- TYPE ALIGNMENTS. The chain wrote TIMESTAMP (microsecond default
-- precision); Prisma 7's DateTime maps to TIMESTAMP(3) — the ALTERs are a
-- pure precision alignment, no tz semantics change, no data rewrite risk.
--
-- REVERSE-DRIFT CLEANUP (chain-built indexes the schema never declared —
-- verified against schema.prisma before dropping): StorageUsage_
-- organizationId_key is REDUNDANT (stage3b built it next to the
-- organizationId PRIMARY KEY that already enforces the uniqueness the
-- storage-quota upserts ride); GraphicsImport_videoId_idx and
-- UsageRecord_videoId_createdAt_idx are s126/s113-era perf indexes the
-- declared schema superseded.
--
-- GUARDED FORM (the s127 precedent — production state is operator-gated
-- knowledge): CREATE TABLE/INDEX IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- DROP ... IF EXISTS, and DO-$$ existence-guarded ADD CONSTRAINT — so the
-- migration is a safe no-op on databases already schema-shaped and a
-- correct build on chain-walked databases. NOT a gate weakening: the R-12
-- gate still requires the POST-migration state to equal the schema exactly.
--
-- DEPLOYMENT LAW (DEPLOYMENT.md): production schema changes go through the
-- ONE door (migrate:release, preflight → migrate → version verify) and the
-- T41 staging rehearsal precedes any production application. This migration
-- is additive to the chain; no earlier migration is edited (history is
-- preserved).

-- DropForeignKey
ALTER TABLE "CreditGrant" DROP CONSTRAINT IF EXISTS "CreditGrant_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "CreditGrant" DROP CONSTRAINT IF EXISTS "CreditGrant_userId_fkey";

-- DropForeignKey
ALTER TABLE "CreditLedger" DROP CONSTRAINT IF EXISTS "CreditLedger_userId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT IF EXISTS "Subscription_planId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT IF EXISTS "Subscription_userId_fkey";

-- DropIndex
DROP INDEX IF EXISTS "GraphicsImport_videoId_idx";

-- DropIndex
DROP INDEX IF EXISTS "StorageUsage_organizationId_key";

-- DropIndex
DROP INDEX IF EXISTS "UsageRecord_videoId_createdAt_idx";

-- AlterTable
ALTER TABLE "CreditGrant" ALTER COLUMN "periodStart" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "periodEnd" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CreditLedger" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MusicTrack" ADD COLUMN IF NOT EXISTS "fingerprint" TEXT,
ADD COLUMN IF NOT EXISTS "licenseCategory" TEXT NOT NULL DEFAULT 'unverified',
ADD COLUMN IF NOT EXISTS "licenseExpiry" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "licenseUrl" TEXT,
ADD COLUMN IF NOT EXISTS "licenseVersion" TEXT,
ADD COLUMN IF NOT EXISTS "provenanceJson" TEXT,
ADD COLUMN IF NOT EXISTS "rightsVerifiedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "sourceProvider" TEXT,
ADD COLUMN IF NOT EXISTS "territory" TEXT NOT NULL DEFAULT '*';

-- AlterTable
ALTER TABLE "Plan" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Subscription" ALTER COLUMN "currentPeriodEnd" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "VoiceProfile" ADD COLUMN IF NOT EXISTS "consentBasis" TEXT,
ADD COLUMN IF NOT EXISTS "consentRecordedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "consentText" TEXT,
ADD COLUMN IF NOT EXISTS "remoteVoiceId" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "MusicDirectorPick" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'recommended',
    "mood" TEXT,
    "niche" TEXT,
    "monetized" BOOLEAN NOT NULL DEFAULT false,
    "durationSec" DOUBLE PRECISION,
    "recommendedTrackId" TEXT,
    "approvedTrackId" TEXT,
    "candidatesJson" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MusicDirectorPick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "WebhookDeadLetter" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "eventId" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "error" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'dead',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "redeemedAt" TIMESTAMP(3),

    CONSTRAINT "WebhookDeadLetter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "TierRenderCounter" (
    "organizationId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TierRenderCounter_pkey" PRIMARY KEY ("organizationId","day")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudioProject" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'local',
    "title" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "renderMode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "briefJson" TEXT NOT NULL DEFAULT '{}',
    "briefHash" TEXT NOT NULL DEFAULT '',
    "aspect" TEXT NOT NULL DEFAULT '16:9',
    "fps" INTEGER NOT NULL DEFAULT 30,
    "voice" TEXT NOT NULL DEFAULT 'tongtong',
    "tone" TEXT NOT NULL DEFAULT 'informative',
    "currentPlanRevisionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlanRevision" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "parentRevision" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "lane" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "fingerprint" TEXT NOT NULL,
    "briefHash" TEXT NOT NULL,
    "planJson" TEXT NOT NULL,
    "laneDocJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AssetRecord" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "provider" TEXT,
    "storageKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "license" TEXT NOT NULL,
    "sceneRef" TEXT,
    "bytes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AudioReceiptRecord" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "sampleRate" INTEGER NOT NULL,
    "channels" INTEGER NOT NULL,
    "receiptJson" TEXT NOT NULL,
    "narrationAssetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AudioReceiptRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "RenderJob" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "stage" TEXT,
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "label" TEXT,
    "failureClass" TEXT,
    "failureDetail" TEXT,
    "planFingerprint" TEXT,
    "stagesJson" TEXT NOT NULL DEFAULT '[]',
    "eventsJson" TEXT NOT NULL DEFAULT '[]',
    "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "outputKey" TEXT,
    "outputBytes" INTEGER,
    "outputSha256" TEXT,
    "outputContainer" TEXT,
    "outputVideoCodec" TEXT,
    "outputAudioCodec" TEXT,
    "outputWidth" INTEGER,
    "outputHeight" INTEGER,
    "outputFps" INTEGER,
    "outputDurationMs" INTEGER,
    "validatedAt" TIMESTAMP(3),
    "validationJson" TEXT,
    "rendererVersion" TEXT,

    CONSTRAINT "RenderJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "QcReportRecord" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "overall" TEXT NOT NULL,
    "qcProfile" TEXT NOT NULL,
    "planFingerprint" TEXT,
    "checksJson" TEXT NOT NULL,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QcReportRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudioEvent" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "sceneRef" TEXT,
    "level" TEXT NOT NULL DEFAULT 'info',
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewSession" (
    "id" TEXT NOT NULL,
    "manifestHash" TEXT NOT NULL,
    "manifestJson" TEXT NOT NULL,
    "keyJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "label" TEXT NOT NULL,
    "rubricVersion" TEXT NOT NULL DEFAULT 'w1-nine-dimensions-1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMP(3),
    "unmaskedAt" TIMESTAMP(3),

    CONSTRAINT "ReviewSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewArtifact" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "opaqueCode" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "durationSec" DOUBLE PRECISION NOT NULL,
    "sheetStorageKey" TEXT,

    CONSTRAINT "ReviewArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewerAssignment" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "reviewerTag" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "permutationSeed" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "submissionVersion" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ReviewerAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewScore" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewEvent" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "artifactId" TEXT,
    "type" TEXT NOT NULL,
    "metadataJson" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ReviewReceipt" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "aggregateJson" TEXT NOT NULL,
    "rawScoresHash" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MusicDirectorPick_videoId_idx" ON "MusicDirectorPick"("videoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MusicDirectorPick_organizationId_status_idx" ON "MusicDirectorPick"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "WebhookDeadLetter_eventId_key" ON "WebhookDeadLetter"("eventId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "WebhookDeadLetter_status_createdAt_idx" ON "WebhookDeadLetter"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "TierRenderCounter_updatedAt_idx" ON "TierRenderCounter"("updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudioProject_organizationId_updatedAt_idx" ON "StudioProject"("organizationId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StudioProject_id_organizationId_key" ON "StudioProject"("id", "organizationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PlanRevision_projectId_status_idx" ON "PlanRevision"("projectId", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PlanRevision_projectId_revision_key" ON "PlanRevision"("projectId", "revision");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AssetRecord_projectId_kind_idx" ON "AssetRecord"("projectId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AssetRecord_projectId_assetId_key" ON "AssetRecord"("projectId", "assetId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AudioReceiptRecord_projectId_idx" ON "AudioReceiptRecord"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RenderJob_idempotencyKey_key" ON "RenderJob"("idempotencyKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RenderJob_projectId_state_idx" ON "RenderJob"("projectId", "state");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "QcReportRecord_projectId_ranAt_idx" ON "QcReportRecord"("projectId", "ranAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudioEvent_projectId_createdAt_idx" ON "StudioEvent"("projectId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ReviewArtifact_sessionId_opaqueCode_key" ON "ReviewArtifact"("sessionId", "opaqueCode");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ReviewerAssignment_tokenHash_key" ON "ReviewerAssignment"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReviewScore_assignmentId_version_idx" ON "ReviewScore"("assignmentId", "version");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReviewEvent_assignmentId_at_idx" ON "ReviewEvent"("assignmentId", "at");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "MusicTrack_licenseCategory_idx" ON "MusicTrack"("licenseCategory");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Plan_tier_key" ON "Plan"("tier");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MusicDirectorPick_organizationId_fkey') THEN
    ALTER TABLE "MusicDirectorPick" ADD CONSTRAINT "MusicDirectorPick_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Subscription_planId_fkey') THEN
    ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Subscription_userId_fkey') THEN
    ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CreditGrant_userId_fkey') THEN
    ALTER TABLE "CreditGrant" ADD CONSTRAINT "CreditGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CreditGrant_subscriptionId_fkey') THEN
    ALTER TABLE "CreditGrant" ADD CONSTRAINT "CreditGrant_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CreditLedger_userId_fkey') THEN
    ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CreditLedger_subscriptionId_fkey') THEN
    ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WebhookDeadLetter_organizationId_fkey') THEN
    ALTER TABLE "WebhookDeadLetter" ADD CONSTRAINT "WebhookDeadLetter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TierRenderCounter_organizationId_fkey') THEN
    ALTER TABLE "TierRenderCounter" ADD CONSTRAINT "TierRenderCounter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PlanRevision_projectId_organizationId_fkey') THEN
    ALTER TABLE "PlanRevision" ADD CONSTRAINT "PlanRevision_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssetRecord_projectId_organizationId_fkey') THEN
    ALTER TABLE "AssetRecord" ADD CONSTRAINT "AssetRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AudioReceiptRecord_projectId_organizationId_fkey') THEN
    ALTER TABLE "AudioReceiptRecord" ADD CONSTRAINT "AudioReceiptRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RenderJob_projectId_organizationId_fkey') THEN
    ALTER TABLE "RenderJob" ADD CONSTRAINT "RenderJob_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'QcReportRecord_projectId_organizationId_fkey') THEN
    ALTER TABLE "QcReportRecord" ADD CONSTRAINT "QcReportRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudioEvent_projectId_organizationId_fkey') THEN
    ALTER TABLE "StudioEvent" ADD CONSTRAINT "StudioEvent_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReviewArtifact_sessionId_fkey') THEN
    ALTER TABLE "ReviewArtifact" ADD CONSTRAINT "ReviewArtifact_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReviewerAssignment_sessionId_fkey') THEN
    ALTER TABLE "ReviewerAssignment" ADD CONSTRAINT "ReviewerAssignment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReviewScore_assignmentId_fkey') THEN
    ALTER TABLE "ReviewScore" ADD CONSTRAINT "ReviewScore_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ReviewerAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReviewEvent_assignmentId_fkey') THEN
    ALTER TABLE "ReviewEvent" ADD CONSTRAINT "ReviewEvent_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ReviewerAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReviewReceipt_sessionId_fkey') THEN
    ALTER TABLE "ReviewReceipt" ADD CONSTRAINT "ReviewReceipt_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

