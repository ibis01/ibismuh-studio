ALTER TABLE "StudioProject" ADD COLUMN IF NOT EXISTS "contentPolicy" TEXT;

CREATE TABLE IF NOT EXISTS "StoryAssetDecision" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "projectId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "sceneId" TEXT NOT NULL,
  "assetId" TEXT,
  "status" TEXT NOT NULL,
  "reason" TEXT,
  "actor" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "StoryAssetDecision_projectId_sceneId_key" ON "StoryAssetDecision"("projectId", "sceneId");
CREATE INDEX IF NOT EXISTS "StoryAssetDecision_organizationId_status_idx" ON "StoryAssetDecision"("organizationId", "status");
DO $$ BEGIN
  ALTER TABLE "StoryAssetDecision" ADD CONSTRAINT "StoryAssetDecision_projectId_organizationId_fkey"
    FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
