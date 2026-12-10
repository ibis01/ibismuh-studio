-- ADR 0004 (multi-engine Phase 2 / S2): persist engine identity on the
-- canonical /videos surface — the one identity law for both surfaces
-- (StudioProject.lane already exists; the older Video row reconstructed it
-- from (format, renderMode) with a standing story+kenburns ambiguity).
-- ADDITIVE + NULLABLE during transition: the backfill script
-- (scripts/backfill-video-lane.mts) derives values from (format, renderMode)
-- idempotently and records its rationale per row; unknown pairs stay NULL
-- for a human decision. New rows persist the picked preset at creation.
-- No destructive change; no behavioral change for un-migrated rows.
ALTER TABLE "Video" ADD COLUMN "lane" TEXT;
