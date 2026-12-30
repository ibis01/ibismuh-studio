-- Additive LNT-A metadata only. No backfill or activation of legacy audio paths.
BEGIN;
ALTER TABLE "Video" ADD COLUMN "currentLegacyNarrationTakeId" TEXT;
CREATE TABLE "LegacyNarrationTake" (
  "id" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "parentTakeId" TEXT,
  "jobId" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "sourceSha256" TEXT NOT NULL,
  "manifestSha256" TEXT NOT NULL,
  "manifestJson" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyNarrationTake_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Video_current_legacy_take_key" ON "Video"("currentLegacyNarrationTakeId","id","organizationId");
CREATE UNIQUE INDEX "LegacyNarrationTake_jobId_key" ON "LegacyNarrationTake"("jobId");
CREATE UNIQUE INDEX "LegacyNarrationTake_identity_key" ON "LegacyNarrationTake"("id","videoId","organizationId");
CREATE INDEX "LegacyNarrationTake_history_idx" ON "LegacyNarrationTake"("videoId","organizationId","createdAt");
ALTER TABLE "LegacyNarrationTake" ADD CONSTRAINT "LegacyNarrationTake_videoId_organizationId_fkey" FOREIGN KEY ("videoId","organizationId") REFERENCES "Video"("id","organizationId") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "LegacyNarrationTake" ADD CONSTRAINT "LegacyNarrationTake_parentTakeId_videoId_organizationId_fkey" FOREIGN KEY ("parentTakeId","videoId","organizationId") REFERENCES "LegacyNarrationTake"("id","videoId","organizationId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Video" ADD CONSTRAINT "Video_currentLegacyNarrationTakeId_id_organizationId_fkey" FOREIGN KEY ("currentLegacyNarrationTakeId","id","organizationId") REFERENCES "LegacyNarrationTake"("id","videoId","organizationId") ON DELETE NO ACTION ON UPDATE NO ACTION;
COMMIT;
