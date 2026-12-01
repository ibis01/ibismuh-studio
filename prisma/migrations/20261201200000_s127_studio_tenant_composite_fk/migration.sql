-- 2026-12 P2 (remote review finding: relational integrity) — the studio
-- lane's child rows (PlanRevision, AssetRecord, AudioReceiptRecord,
-- RenderJob, QcReportRecord, StudioEvent) stored BOTH projectId and
-- organizationId, but their project relation was keyed by projectId ALONE:
-- nothing at the database level stopped a child row from carrying an
-- organizationId that disagreed with its parent project's. This migration
-- adds the composite tenant key — StudioProject(id, organizationId) unique,
-- children referencing it with a composite foreign key — so the database
-- enforces what the routes previously only assumed.
--
-- GUARDED: the studio-lane tables are created by `prisma db push` (they
-- postdate the chain — audit_f2's own guards acknowledge a chain-walked
-- database may not have them yet). On a database without StudioProject this
-- is a no-op; when the lane's CREATE TABLEs join the chain they must be
-- created WITH these constraints.
--
-- PRE-FLIGHT AUDIT: the composite FK cannot land while any existing child
-- row disagrees with its parent's organization. Rather than fail with an
-- opaque constraint-violation message, the audit names the exact counts per
-- table — the operator repairs those rows explicitly (rows are NEVER
-- silently reassigned across tenants by a migration).

DO $$
DECLARE
  bad_plan_revisions   int := 0;
  bad_assets           int := 0;
  bad_audio_receipts   int := 0;
  bad_render_jobs      int := 0;
  bad_qc_reports       int := 0;
  bad_events           int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                  WHERE table_schema = 'public' AND table_name = 'StudioProject') THEN
    RETURN; -- chain-walked database without the studio lane — nothing to do
  END IF;

  SELECT COUNT(*) INTO bad_plan_revisions FROM "PlanRevision" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";
  SELECT COUNT(*) INTO bad_assets FROM "AssetRecord" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";
  SELECT COUNT(*) INTO bad_audio_receipts FROM "AudioReceiptRecord" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";
  SELECT COUNT(*) INTO bad_render_jobs FROM "RenderJob" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";
  SELECT COUNT(*) INTO bad_qc_reports FROM "QcReportRecord" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";
  SELECT COUNT(*) INTO bad_events FROM "StudioEvent" c
    JOIN "StudioProject" p ON p."id" = c."projectId"
    WHERE p."organizationId" <> c."organizationId";

  IF bad_plan_revisions + bad_assets + bad_audio_receipts + bad_render_jobs
     + bad_qc_reports + bad_events > 0 THEN
    RAISE EXCEPTION
      's127 tenant-composite pre-flight: cross-organization child rows exist — PlanRevision=%, AssetRecord=%, AudioReceiptRecord=%, RenderJob=%, QcReportRecord=%, StudioEvent=%. Repair these rows (align each child''s organizationId with its project''s, or delete orphans) before applying; this migration never reassigns tenant ownership silently.',
      bad_plan_revisions, bad_assets, bad_audio_receipts, bad_render_jobs, bad_qc_reports, bad_events;
  END IF;

  -- The composite key on the parent (the FK target).
  EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS "StudioProject_id_organizationId_key" ON "StudioProject"("id", "organizationId")';

  -- Swap each child's single-column project FK for the composite tenant FK.
  EXECUTE 'ALTER TABLE "PlanRevision" DROP CONSTRAINT IF EXISTS "PlanRevision_projectId_fkey"';
  EXECUTE 'ALTER TABLE "PlanRevision" ADD CONSTRAINT "PlanRevision_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';

  EXECUTE 'ALTER TABLE "AssetRecord" DROP CONSTRAINT IF EXISTS "AssetRecord_projectId_fkey"';
  EXECUTE 'ALTER TABLE "AssetRecord" ADD CONSTRAINT "AssetRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';

  EXECUTE 'ALTER TABLE "AudioReceiptRecord" DROP CONSTRAINT IF EXISTS "AudioReceiptRecord_projectId_fkey"';
  EXECUTE 'ALTER TABLE "AudioReceiptRecord" ADD CONSTRAINT "AudioReceiptRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';

  EXECUTE 'ALTER TABLE "RenderJob" DROP CONSTRAINT IF EXISTS "RenderJob_projectId_fkey"';
  EXECUTE 'ALTER TABLE "RenderJob" ADD CONSTRAINT "RenderJob_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';

  EXECUTE 'ALTER TABLE "QcReportRecord" DROP CONSTRAINT IF EXISTS "QcReportRecord_projectId_fkey"';
  EXECUTE 'ALTER TABLE "QcReportRecord" ADD CONSTRAINT "QcReportRecord_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';

  EXECUTE 'ALTER TABLE "StudioEvent" DROP CONSTRAINT IF EXISTS "StudioEvent_projectId_fkey"';
  EXECUTE 'ALTER TABLE "StudioEvent" ADD CONSTRAINT "StudioEvent_projectId_organizationId_fkey" FOREIGN KEY ("projectId", "organizationId") REFERENCES "StudioProject"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE';
END
$$;
