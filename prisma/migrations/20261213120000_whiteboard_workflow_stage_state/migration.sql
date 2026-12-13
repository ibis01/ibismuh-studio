-- Whiteboard production workflow (M1 slice) — the persisted stage state
-- machine. ADDITIVE: two new tables, no existing column or table is touched.
-- Videos without a workflow row behave exactly as before. Implementation
-- receipt: docs/whiteboard/workflow-slice-m1.md.

CREATE TABLE "WhiteboardWorkflow" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'guided',
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "revisionLog" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhiteboardWorkflow_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhiteboardWorkflow_videoId_key" ON "WhiteboardWorkflow"("videoId");
CREATE INDEX "WhiteboardWorkflow_organizationId_videoId_idx" ON "WhiteboardWorkflow"("organizationId", "videoId");

CREATE TABLE "WhiteboardStageState" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "inputArtifacts" JSONB,
    "outputArtifacts" JSONB,
    "providerUsed" TEXT,
    "fallbackUsed" BOOLEAN NOT NULL DEFAULT false,
    "fallbackNote" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "errorReason" TEXT,
    "blockedReason" TEXT,
    "revisionReason" TEXT,
    "dependencyFingerprint" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhiteboardStageState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhiteboardStageState_workflowId_stageId_key" ON "WhiteboardStageState"("workflowId", "stageId");
CREATE INDEX "WhiteboardStageState_organizationId_workflowId_idx" ON "WhiteboardStageState"("organizationId", "workflowId");

ALTER TABLE "WhiteboardStageState" ADD CONSTRAINT "WhiteboardStageState_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "WhiteboardWorkflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
