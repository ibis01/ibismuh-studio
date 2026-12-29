// Read-only startup guard for local development. Never migrate on dev start.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { resolveDatabaseUrl } from "../src/lib/ibismuh/datasource-url.mjs";
import { localSqlitePath } from "./lib/sqlite-local-update.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const url = resolveDatabaseUrl();
if (!url) {
  console.error("[local-dev] DATABASE_URL is missing. Run npm install, then npm run setup:local for a local SQLite studio.");
  process.exit(1);
}
if (!url.startsWith("file:")) process.exit(0); // PostgreSQL release path is unchanged.

// Prisma's generator formats alignment and moves @@ attributes; compare
// statements within each block, preserving quoted literals and block identity.
function schemaShape(source) {
  const blocks = [];
  let block = null;
  for (const line of source.split(/\r?\n/)) {
    const tokens = line.match(/"(?:\\.|[^"\\])*"|\/\/.*$|[^\s"]+/g) ?? [];
    const words = tokens.filter(t => !t.startsWith("//"));
    const value = words.join(" ");
    if (!value) continue;
    if (block === null) {
      if (!value.endsWith("{")) throw new Error("Unexpected schema block");
      block = { header: value, lines: [] };
    } else if (value === "}") {
      blocks.push([block.header, block.lines.sort()]);
      block = null;
    } else block.lines.push(value);
  }
  if (block) throw new Error("Incomplete schema block");
  return JSON.stringify(blocks.sort((a,b)=>a[0].localeCompare(b[0])));
}

try {
  const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
  const sqlite = readFileSync(join(root, "prisma/schema.sqlite.prisma"), "utf8");
  const client = readFileSync(join(root, "node_modules/.prisma/client/schema.prisma"), "utf8");
  const expected = schema.replace(/datasource db \{\s*provider = "postgresql"/, 'datasource db {\n  provider = "sqlite"');
  if (schemaShape(expected) !== schemaShape(sqlite) || schemaShape(sqlite) !== schemaShape(client))
    throw new Error("Stale Prisma schema/client.");
  const { Prisma } = await import("@prisma/client");
  const file = localSqlitePath(root, url);
  if (!existsSync(file)) throw new Error("Local database does not exist.");
  const db = new DatabaseSync(file, { readOnly: true, timeout: 10000 });
  try {
    const columns = db.prepare("SELECT name FROM pragma_table_info(?)");
    // DMMF lists stored scalar fields and relationship pseudo-fields. Only
    // stored columns belong to the actual SQLite table.
    for (const model of Prisma.dmmf.datamodel.models) {
      const names = new Set(columns.all(model.dbName ?? model.name).map(row => row.name));
      if (model.fields.some(f => f.kind !== "object" && !names.has(f.dbName ?? f.name)))
        throw new Error("Local database schema is stale.");
    }
  } finally { db.close(); }
} catch {
  console.error("\n[local-dev] SQLite schema/client is missing, stale, or unreadable.\nStop Studio and its worker, then run npm run setup:local and npm run dev.\nThe local setup creates a private backup of any existing database before updating; no reset or accept-data-loss.\n");
  process.exit(1);
}
