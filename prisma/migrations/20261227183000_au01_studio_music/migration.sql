ALTER TABLE "StudioProject" ADD COLUMN "musicSelectionJson" TEXT;
ALTER TABLE "RenderJob" ADD COLUMN "musicMixJson" TEXT;
ALTER TABLE "RenderJob" ADD COLUMN "musicMixFingerprint" TEXT;
ALTER TABLE "MusicTrack" ADD COLUMN "storageFingerprint" TEXT;
