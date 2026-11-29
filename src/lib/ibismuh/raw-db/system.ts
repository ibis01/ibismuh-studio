// RAW-DB GATEWAY · SYSTEM & INTEGRATIONS — the approved unscoped client for
// cross-tenant system surfaces (2026-11-23 hardening, Phase 6).
//
// WHY raw access is legitimate here: per-USER (not per-organization) stores
// — user settings, provider credentials, YouTube account links, the
// account deletion/export surfaces — resolve by userId before any
// organization exists in the request, and the zai config sync touches the
// process-wide SDK configuration. Account deletion sweeps every org the
// user belongs to (the mandate's "never automatically delete user data" is
// honored: deletion is the explicit, user-initiated flow).
//
// APPROVED IMPORTERS: settings.ts, zai-client.ts, zai-config.ts, youtube.ts,
// graphics/import-store.ts, the account/youtube API routes, and the diag
// route (api/diag — the deployment self-probe: its whole point is to load
// the DB client stack AT REQUEST TIME and report whether it loads/talks, so
// it reaches the raw client through THIS gateway instead of a dynamic
// import("@/lib/db") bypass).
export { rawDatabase } from "../tenant-db";
