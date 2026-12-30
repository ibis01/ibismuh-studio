ALTER TABLE "ProviderCredential" ADD COLUMN "revisionToken" TEXT;
ALTER TABLE "GroqDirectorGrant" ADD COLUMN "authorityJson" TEXT, ADD COLUMN "authoritySignature" TEXT;
