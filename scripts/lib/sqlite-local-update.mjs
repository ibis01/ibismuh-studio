// Local maintenance uses the same schema-relative URL as Prisma and the app.
// An online SQLite backup reads committed WAL contents, unlike copying *.db.
import { existsSync, mkdirSync, mkdtempSync, openSync, closeSync, chmodSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import { resolveSqliteFileUrl } from "../../src/lib/ibismuh/datasource-url.mjs";

export function localSqlitePath(root, url) {
  if (!url.startsWith("file:")) throw new Error("Local setup requires a file: SQLite DATABASE_URL.");
  const path = resolveSqliteFileUrl(url, join(root, "prisma")).slice(5).split("?", 1)[0];
  if (!isAbsolute(path) || path.includes("\0") || path.startsWith("//") || path.includes("%") || path.includes("#"))
    throw new Error("Local maintenance requires an unambiguous filesystem path in DATABASE_URL (no URI escapes or fragments).");
  return path;
}

// Called only immediately before a schema-writing command, never on dev start.
// Fresh databases need no snapshot; existing ones must have a verifiable one.
export async function backupExistingSqlite(root, url) {
  const path = localSqlitePath(root, url);
  if (!existsSync(path)) return null;
  const parent = join(root, "backups");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const folder = mkdtempSync(join(parent, "local-schema-"));
  chmodSync(folder, 0o700);
  const destination = join(folder, "before-update.db");
  closeSync(openSync(destination, "wx", 0o600));
  const source = new DatabaseSync(path, { readOnly: true, timeout: 10000 });
  try {
    await backup(source, destination);
  } finally {
    source.close();
  }
  const copy = new DatabaseSync(destination, { readOnly: true });
  try {
    const checks = copy.prepare("PRAGMA quick_check").all();
    if (checks.length !== 1 || checks[0].quick_check !== "ok") throw new Error("SQLite backup integrity check failed.");
  } finally {
    copy.close();
  }
  console.log("[local-db] Private verified backup:", destination);
  return destination;
}
