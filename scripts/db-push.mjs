// The dialect-by-protocol law for the bare `db:push` entry — the same law
// postinstall.mjs already enforces for generate/push during install.
//
// Why: the boot chain (.zscripts/dev.sh) runs `bun run db:push` with no
// --schema flag. A bare `prisma db push` reads prisma.config.ts, whose
// schema is the POSTGRES one, so a SQLite sandbox (DATABASE_URL=file:...)
// crashed the boot with P1012 — "the URL must start with the protocol
// `file:`" — even after a successful install. This script picks the right
// schema from the URL protocol, exactly like postinstall.mjs does.

import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The ONE law for DATABASE_URL resolution (process env first, then .env) —
// the same module prisma.config.ts, the runtime factory and the queue's
// local-datasource check consume. This script no longer parses .env itself.
import { backupExistingSqlite } from './lib/sqlite-local-update.mjs';
import { resolveDatabaseUrl } from '../src/lib/ibismuh/datasource-url.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// resolveDatabaseUrl() reads .env from the process CWD; chdir pins that to
// the project root so the law's .env leg stays root-relative (the .env lookup
// used to be pinned to join(root, '.env')) no matter where the operator
// invoked the script from — and the prisma CLI below always ran with
// cwd: root anyway.
process.chdir(root);

// DATABASE_URL with the postinstall precedence (process env FIRST, then the
// local .env), then the SQLite fallback for fresh clones (postinstall will
// already have written the .env by the time the boot chain reaches db:push,
// so this branch is a safety net for bare invocations).
const url = resolveDatabaseUrl() || 'file:../db/custom.db';

const isSqlite = url.startsWith('file:');
const schema = isSqlite ? 'prisma/schema.sqlite.prisma' : 'prisma/schema.prisma';
console.log(`[db-push] DATABASE_URL protocol: ${isSqlite ? 'file: (SQLite)' : 'postgres'}`);
console.log(`[db-push] prisma db push --schema ${schema}`);

if (isSqlite) await backupExistingSqlite(root, url);
execFileSync(
  join(root, 'node_modules', '.bin', 'prisma'),
  ['db', 'push', '--schema', schema],
  { stdio: 'inherit', cwd: root, env: { ...process.env, DATABASE_URL: url } }
);
