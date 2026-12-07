-- Programme V — the introduction system's independent voice approval.
-- The scene-1 (hook) read is previewed, regenerated, re-voiced and then
-- APPROVED separately from the body (POST /api/videos/[id]/studio/voice/
-- opening, action "approve"). Null = not approved yet — the render does
-- not gate on it; the gate is editorial, surfaced in the studio.
-- The SQLite mirror rides schema sync (schema.sqlite.prisma, db push);
-- this file is the Postgres chain's additive step (the pg-CI + Docker-
-- smoke receipt).
ALTER TABLE "Video" ADD COLUMN "openingVoiceApprovedAt" TIMESTAMP(3);
