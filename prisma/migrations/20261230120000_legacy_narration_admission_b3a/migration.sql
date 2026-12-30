-- LNT-B3a: inactive durable namespace/gross-hold metadata foundation.
-- No existing row is rewritten or backfilled, and no runtime writer is enabled.
CREATE TABLE "LegacyNarrationAdmission" (
    "admissionId" TEXT NOT NULL,
    "namespaceId" TEXT NOT NULL,
    "namespaceClaimId" TEXT NOT NULL,
    "holdId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "takeId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "manifestSha256" TEXT NOT NULL,
    "admissionBinding" TEXT NOT NULL,
    "recordJson" TEXT NOT NULL,
    "recordFingerprint" TEXT NOT NULL,
    "reservedBytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LegacyNarrationAdmission_pkey" PRIMARY KEY ("admissionId")
);

CREATE UNIQUE INDEX "LegacyNarrationAdmission_namespaceId_key" ON "LegacyNarrationAdmission"("namespaceId");
CREATE UNIQUE INDEX "LegacyNarrationAdmission_namespaceClaimId_key" ON "LegacyNarrationAdmission"("namespaceClaimId");
CREATE UNIQUE INDEX "LegacyNarrationAdmission_holdId_key" ON "LegacyNarrationAdmission"("holdId");
CREATE UNIQUE INDEX "LegacyNarrationAdmission_jobId_key" ON "LegacyNarrationAdmission"("jobId");
CREATE UNIQUE INDEX "LegacyNarrationAdmission_scope_key" ON "LegacyNarrationAdmission"("organizationId", "videoId", "takeId");
CREATE INDEX "LegacyNarrationAdmission_organizationId_idx" ON "LegacyNarrationAdmission"("organizationId");

ALTER TABLE "LegacyNarrationAdmission" ADD CONSTRAINT "LegacyNarrationAdmission_videoId_organizationId_fkey"
FOREIGN KEY ("videoId", "organizationId") REFERENCES "Video"("id", "organizationId") ON DELETE RESTRICT ON UPDATE NO ACTION;
