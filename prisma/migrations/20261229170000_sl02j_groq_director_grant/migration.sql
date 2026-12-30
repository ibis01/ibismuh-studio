CREATE TABLE "GroqDirectorGrant" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountRef" TEXT NOT NULL,
  "tenantRef" TEXT NOT NULL,
  "actorRef" TEXT NOT NULL,
  "projectRef" TEXT NOT NULL,
  "credentialRevisionRef" TEXT NOT NULL,
  "grantDigest" TEXT NOT NULL,
  "consentDigest" TEXT NOT NULL,
  "reviewDigest" TEXT NOT NULL,
  "wireDigest" TEXT NOT NULL,
  "quotaWindowsJson" TEXT NOT NULL,
  "tokenCeiling" INTEGER NOT NULL,
  "phase" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "consumedAt" TIMESTAMP(3),
  "billingEvidenceDigest" TEXT,
  "retainedId" TEXT,
  CONSTRAINT "GroqDirectorGrant_retainedId_fkey" FOREIGN KEY ("retainedId") REFERENCES "ProviderSpendRetention"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GroqDirectorGrant_retainedId_key" ON "GroqDirectorGrant"("retainedId");
CREATE UNIQUE INDEX "GroqDirectorGrant_accountRef_wireDigest_key" ON "GroqDirectorGrant"("accountRef","wireDigest");
