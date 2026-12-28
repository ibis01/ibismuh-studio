-- SL01D append-only authored slide lineage: old rows remain unlineaged.
ALTER TABLE "Video"
  ADD COLUMN "authoredSlideRootId" TEXT,
  ADD COLUMN "authoredSlideParentId" TEXT,
  ADD COLUMN "authoredSlideRevision" INTEGER,
  ADD COLUMN "authoredSlideCurrentRootId" TEXT;

CREATE UNIQUE INDEX "Video_id_organizationId_key" ON "Video"("id", "organizationId");
CREATE UNIQUE INDEX "Video_authored_revision_key" ON "Video"("organizationId", "authoredSlideRootId", "authoredSlideRevision");
CREATE UNIQUE INDEX "Video_authored_current_key" ON "Video"("organizationId", "authoredSlideCurrentRootId");

ALTER TABLE "Video" ADD CONSTRAINT "Video_authoredSlideRootId_organizationId_fkey"
  FOREIGN KEY ("authoredSlideRootId", "organizationId") REFERENCES "Video"("id", "organizationId") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Video" ADD CONSTRAINT "Video_authoredSlideParentId_organizationId_fkey"
  FOREIGN KEY ("authoredSlideParentId", "organizationId") REFERENCES "Video"("id", "organizationId") ON DELETE NO ACTION ON UPDATE NO ACTION;
