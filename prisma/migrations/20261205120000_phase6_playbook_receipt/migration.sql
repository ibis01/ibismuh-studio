-- WB-PLAYBOOKS Phase Six: the row-lane direction receipt.
-- Additive nullable column on Video (the verifyReport/commentsKit house
-- pattern). Null = legacy row / no direction applied — behavior unchanged.
ALTER TABLE "Video" ADD COLUMN "playbookReceipt" TEXT;
