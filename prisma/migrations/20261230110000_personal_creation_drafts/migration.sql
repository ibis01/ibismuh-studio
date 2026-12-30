CREATE TABLE "PersonalCreationDraft" (
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "revision" TEXT NOT NULL,
  "payloadJson" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PersonalCreationDraft_pkey" PRIMARY KEY ("organizationId", "userId", "kind")
);

CREATE INDEX "PersonalCreationDraft_userId_idx" ON "PersonalCreationDraft"("userId");
ALTER TABLE "PersonalCreationDraft" ADD CONSTRAINT "PersonalCreationDraft_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "Membership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
