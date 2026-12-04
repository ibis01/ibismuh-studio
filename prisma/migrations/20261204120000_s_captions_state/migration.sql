-- Slice 3 (Phase One §4.3) — the captions lane's independent completion state.
-- "ok" = the subtitles.srt artifact landed in storage; "failed" = the publish
-- errored (retry via POST /api/videos/[id]/captions — no re-render); null =
-- not attempted / pre-slice row / lane with no captions path.
-- The SQLite mirror rides schema sync (schema.sqlite.prisma); this file is
-- the Postgres chain's additive step (the pg-CI + Docker-smoke receipt).
ALTER TABLE "Video" ADD COLUMN "captionsState" TEXT;
