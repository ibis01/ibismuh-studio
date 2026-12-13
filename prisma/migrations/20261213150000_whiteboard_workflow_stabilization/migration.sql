-- Whiteboard production workflow stabilization (PR #97) — ADDITIVE columns on
-- the existing WhiteboardWorkflow table. No existing column or table is
-- touched; rows without the new columns default cleanly.
--
-- stateVersion — optimistic-concurrency guard: every mutating persist
-- verifies + bumps it inside its transaction (a concurrent mutation gets a
-- stable wb_workflow_conflict instead of silently overwriting stage rows).
--
-- jobBindings — async stage-job bindings { [jobId]: { stage, revision,
-- boundAt } }: the completion hook records the outcome server-side onto the
-- bound stage+revision; a late completion of a superseded revision is ignored.

ALTER TABLE "WhiteboardWorkflow" ADD COLUMN "stateVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "WhiteboardWorkflow" ADD COLUMN "jobBindings" JSONB;
