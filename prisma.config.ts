// Prisma 7 config (the P1012 migration): schema files no longer carry
// connection URLs — the CLI (migrate/db push/generate) reads the datasource
// URL from here, and the RUNTIME client (src/lib/db.ts) builds driver
// adapters per protocol. dotenv is bundled with @prisma/config.
//
// 2026-11-29 — the "no such table: CreditLedger" incident: the CLI resolved a
// RELATIVE file: URL (`file:../db/custom.db`) against the process CWD, so
// `prisma db push` landed the schema in <parent>/db/custom.db while the
// runtime factory opened <root>/db/custom.db (schema-dir-relative) —
// better-sqlite3 silently auto-created the empty file and every query failed
// with "no such table", one module at a time. The datasource URL now rides
// the SAME translation the runtime uses (src/lib/ibismuh/datasource-url.mjs):
// relative file: paths resolve against the directory that holds the schema
// files, so the CLI and the app always open the same database file. Postgres
// URLs pass through untouched.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "@prisma/config";
import { resolveDatabaseUrl, resolveSqliteFileUrl } from "./src/lib/ibismuh/datasource-url.mjs";

// The schema-dir anchor: prisma.config.ts sits in the repo root and the
// schema files live in prisma/, so a relative file: URL resolves against
// <config-dir>/prisma — matching the runtime factory's
// path.join(process.cwd(), "prisma") anchor exactly.
const schemaDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "prisma");

const resolvedUrl = resolveSqliteFileUrl(resolveDatabaseUrl(), schemaDir);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // A computed absolute URL when DATABASE_URL is set (file: or postgres);
    // fall back to env() when unset so the CLI reports the missing variable
    // itself (the honest error, unchanged).
    url: resolvedUrl || env("DATABASE_URL"),
  },
});
