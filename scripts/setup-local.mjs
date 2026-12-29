// Explicit, non-destructive local update. Stop Studio and its worker first.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDatabaseUrl, resolveSqliteFileUrl } from "../src/lib/ibismuh/datasource-url.mjs";
import { backupExistingSqlite } from "./lib/sqlite-local-update.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const url = resolveDatabaseUrl();
if (!url.startsWith("file:") || process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.FLY_MACHINE_ID) {
  console.error("[local-db] Refusing local setup: configure a local file: DATABASE_URL (npm install for a fresh clone). PostgreSQL uses npm run migrate:release.");
  process.exit(1);
}
const options = { cwd: root, stdio: "inherit", env: { ...process.env, DATABASE_URL: resolveSqliteFileUrl(url, join(root, "prisma")) } };
const run = (args) => execFileSync(process.execPath, args, options);
const prisma = (args) => execFileSync(join(root, "node_modules", ".bin", "prisma"), args, options);
try {
  // Backup comes before changes to the database, including the stage2 transition.
  await backupExistingSqlite(root, url);
  run(["scripts/sync-sqlite-schema.mjs"]);
  prisma(["generate", "--schema", "prisma/schema.sqlite.prisma"]);
  prisma(["db", "push", "--schema", "prisma/schema.sqlite.prisma"]);
  run(["scripts/migrate-stage2.mjs"]);
  console.log("[local-db] Ready. Start Studio with npm run dev.");
} catch {
  console.error("[local-db] Update stopped. Do not reset or accept data loss. Existing backup (if any) is retained; review the error above.");
  process.exit(1);
}
