CREATE TABLE "StoryTransitionPreview" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sceneRef" TEXT NOT NULL,
  "planRevisionId" TEXT NOT NULL,
  "planFingerprint" TEXT NOT NULL,
  "previewFingerprint" TEXT NOT NULL,
  "sourceHashesJson" TEXT NOT NULL,
  "style" TEXT NOT NULL,
  "startFrame" INTEGER,
  "frameCount" INTEGER,
  "fps" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "outputKey" TEXT,
  "outputBytes" INTEGER,
  "outputSha256" TEXT,
  "cleanedAt" TIMESTAMP(3),
  "cleanupLeaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StoryTransitionPreview_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StoryTransitionPreview_organizationId_projectId_sceneRef_cr_idx" ON "StoryTransitionPreview" ("organizationId", "projectId", "sceneRef", "createdAt");
CREATE INDEX "StoryTransitionPreview_organizationId_expiresAt_idx" ON "StoryTransitionPreview" ("organizationId", "expiresAt");
CREATE INDEX "StoryTransitionPreview_cleanedAt_expiresAt_idx" ON "StoryTransitionPreview" ("cleanedAt", "expiresAt");
ALTER TABLE "StoryTransitionPreview" ADD CONSTRAINT "StoryTransitionPreview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoryTransitionPreview" ADD CONSTRAINT "StoryTransitionPreview_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
