// Datasource URL resolution — the ONE shared law for every consumer that
// turns DATABASE_URL into a concrete SQLite file (the runtime Prisma factory,
// prisma.config.ts for the CLI, and the queue's local-datasource check).
//
// TWO laws live here:
//
// 1. Precedence (established by postinstall.mjs): the platform env FIRST
//    (Vercel/CI/compose inject it there), then the project .env. The .env
//    fallback is NOT cosmetic: Prisma 6's client auto-loaded .env at runtime,
//    the Prisma 7 adapter model does NOT — under U2 every tsx script, the
//    worker and any plain-node entry without an exported DATABASE_URL starved
//    ("DATABASE_URL is not set") the moment they touched the db. npm scripts /
//    next dev / the standalone server all run from the project root, so the
//    CWD .env is the project's.
//
// 2. Relative file: URLs are SCHEMA-DIR-relative (the v6 connector's rule,
//    still codified in restore-drill.mts:71 and test-backup.mts:71 —
//    '../db/custom.db' = <root>/db/custom.db). Prisma 7's RUNTIME driver
//    adapter resolves relative file: URLs against the process CWD, and the
//    Prisma 7 CLI does the same, so every consumer translates explicitly
//    against the anchor it is given (the factory: <cwd>/prisma; the CLI
//    config: <config-dir>/prisma). Absolute URLs pass through untouched.
//
//    The CWD-vs-schema-dir split was the "no such table: CreditLedger" local-
//    dev incident (2026-11-29): `prisma db push` landed the schema in
//    <parent>/db/custom.db (CWD-relative) while the runtime opened
//    <root>/db/custom.db (schema-dir-relative) — better-sqlite3 silently
//    auto-created the empty file, and every query failed with "no such
//    table" one module at a time. With this module both sides resolve to the
//    SAME file; the boot guard in src/lib/db.ts catches any residual
//    empty-database state loudly instead of leaking per-module errors.
//
// Plain ESM on purpose: tsx (.mts), plain node (.mjs), the Next server
// bundler and the Prisma CLI's jiti config loader all import it without a
// build step. Zero dependencies beyond node: builtins.
import fs from "node:fs";
import path from "node:path";

/** DATABASE_URL with the postinstall precedence: process env, then .env. */
function resolveDatabaseUrl() {
  const direct = (process.env.DATABASE_URL || "").trim();
  if (direct) return direct;
  try {
    const envText = fs.readFileSync(path.join(process.cwd(), ".env"), "utf8");
    const m = envText.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m);
    if (m) return m[1].trim();
  } catch {
    /* no .env — the caller throws the honest error */
  }
  return "";
}

/** True when the URL names a LOCAL SQLite file (no fleet topology is
 *  possible — only processes on this host can ever touch the file). */
function isLocalSqliteUrl(url) {
  return (url || "").startsWith("file:");
}

/** Translate a file: URL's RELATIVE path to an absolute one, anchored at
 *  anchorDir (the caller's schema-dir convention). Query params are
 *  preserved verbatim. Absolute paths (POSIX leading `/` and Windows drive
 *  letters — CI, nightly, the clean-clone probe) pass through untouched.
 *  Non-file: URLs (postgres://…) pass through untouched. */
function resolveSqliteFileUrl(url, anchorDir) {
  if (!url.startsWith("file:")) return url;
  const [pathPart, queryPart] = url.slice("file:".length).split("?", 2);
  if (!pathPart || /^(?:\/|[A-Za-z]:[\\/])/.test(pathPart)) return url;
  const abs = path.resolve(anchorDir, pathPart);
  return `file:${abs}${queryPart ? `?${queryPart}` : ""}`;
}

export { resolveDatabaseUrl, isLocalSqliteUrl, resolveSqliteFileUrl };
