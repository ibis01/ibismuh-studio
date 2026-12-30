ALTER TABLE "GroqDirectorGrant" ADD COLUMN "nativeJobId" TEXT, ADD COLUMN "nativeJobPayloadDigest" TEXT, ADD COLUMN "nativeJobBindingSignature" TEXT;
CREATE UNIQUE INDEX "GroqDirectorGrant_nativeJobId_key" ON "GroqDirectorGrant"("nativeJobId");
