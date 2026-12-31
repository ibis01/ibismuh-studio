-- Legacy bearer rows cannot establish their original organization. Never infer
-- it from current memberships; retain rows for metadata/revocation and reissue.
-- Existing sessions keep their original user/org and legacy timestamp check.
BEGIN;
ALTER TABLE "Session" ADD COLUMN "membershipId" TEXT;
ALTER TABLE "ApiToken" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_userId_organizationId_fkey"
    FOREIGN KEY ("userId", "organizationId") REFERENCES "Membership"("userId", "organizationId")
    ON DELETE CASCADE ON UPDATE NO ACTION;
CREATE INDEX "ApiToken_userId_organizationId_idx" ON "ApiToken"("userId", "organizationId");
COMMIT;
