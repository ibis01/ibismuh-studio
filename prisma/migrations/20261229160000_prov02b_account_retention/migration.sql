-- Additive, operator-only pseudonymous retention preflight. No existing
-- table, customer FK, deletion rule, or legacy spend row is modified.
CREATE TABLE "ProviderSpendRetention" (
    "id" TEXT NOT NULL,
    "accountRef" TEXT NOT NULL,
    "tenantRef" TEXT NOT NULL,
    "quotaWindowRef" TEXT NOT NULL,
    "windowStartAt" TIMESTAMP(3) NOT NULL,
    "windowEndAt" TIMESTAMP(3) NOT NULL,
    "quoteDigest" TEXT NOT NULL,
    "entitlementDigest" TEXT NOT NULL,
    "accountCapMicroUsd" INTEGER NOT NULL,
    "tenantCapMicroUsd" INTEGER NOT NULL,
    "deploymentCapMicroUsd" INTEGER NOT NULL,
    "windowUnitsCap" INTEGER NOT NULL,
    "reservedUnits" INTEGER NOT NULL,
    "reservedMicroUsd" INTEGER NOT NULL,
    "actualUnits" INTEGER,
    "actualMicroUsd" INTEGER,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "retainUntil" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),
    CONSTRAINT "ProviderSpendRetention_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProviderSpendRetention_accountRef_state_idx" ON "ProviderSpendRetention"("accountRef", "state");
CREATE INDEX "ProviderSpendRetention_accountRef_quotaWindowRef_state_idx" ON "ProviderSpendRetention"("accountRef", "quotaWindowRef", "state");
CREATE INDEX "ProviderSpendRetention_tenantRef_state_idx" ON "ProviderSpendRetention"("tenantRef", "state");
CREATE INDEX "ProviderSpendRetention_retainUntil_idx" ON "ProviderSpendRetention"("retainUntil");
