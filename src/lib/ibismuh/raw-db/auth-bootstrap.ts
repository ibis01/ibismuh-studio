// RAW-DB GATEWAY · AUTH BOOTSTRAP — the approved unscoped client for
// identity establishment (2026-11-23 hardening, Phase 6).
//
// WHY raw access is legitimate here: authentication runs BEFORE a tenant
// context exists. Resolving the session row, the user row, the login
// throttle counters and the password hash all happen with no organizationId
// to scope by — by design. Everything downstream (requireUser onward) MUST
// use the tenant-scoped client (src/lib/ibismuh/tenant-db.ts).
//
// APPROVED IMPORTERS (the auditable inventory — enforced by the ESLint rule
// rawdb/no-direct-import): tenant.ts (session/user bootstrap), auth.ts,
// auth-throttle.ts, and the src/app/api/auth/** routes — including
// auth/lock, whose lock-disable path sweeps the legacy GLOBAL password-hash
// Setting row ("auth.password": a system row, no organizationId — the same
// row auth.ts reads; the lock ran it as a dynamic import("@/lib/db")
// bypass until the Phase-3 wall tightening routed it here).
export { rawDatabase } from "../tenant-db";
