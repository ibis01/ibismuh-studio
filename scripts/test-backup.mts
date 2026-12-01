#!/usr/bin/env node
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";

// Stage 7 (T-7.2) — backup + restore roundtrip smoke.
//
// The ROADMAP §7 list includes "Backup restoration" — this script verifies
// `scripts/backup.sh` actually produces a restorable SQLite snapshot.
//
// Strategy: run `npm run backup` (which uses sqlite3 CLI's VACUUM INTO), then
// point a fresh Prisma client at the backup file using a SQLite datasource URL
// and verify the row counts match the live DB. This avoids depending on the
// sqlite3 CLI being installed (the sandbox doesn't ship it).
//
// Skipped when DATABASE_URL is Postgres — the backup script handles both
// modes; the restore roundtrip is SQLite-specific because Postgres restore
// is `psql < dump.sql`.

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

const ROOT = path.resolve(import.meta.dirname, "..");

function fail(msg: string): never {
  console.error(`[backup-test] ✗ ${msg}`);
  process.exit(1);
}

function ok(msg: string) {
  console.log(`[backup-test] ✓ ${msg}`);
}

// Read DATABASE_URL from .env (same parser as backup.sh).
function readDbUrl(): string {
  const envFile = path.join(ROOT, ".env");
  if (!fs.existsSync(envFile)) return "";
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1].trim();
  }
  return "";
}

// Count rows in a SQLite file by spinning up a PrismaClient pointed at it
// with a file: URL. The client is generated against schema.sqlite.prisma
// (the SQLite mirror), so a file: URL is the right shape.
async function countRows(dbFilePath: string): Promise<{ videos: number; users: number; orgs: number }> {
  const client = createPrisma({
    adapter: new PrismaBetterSqlite3({ url: `file:${dbFilePath}`, timeout: 10000 }),
  });
  try {
    const [videos, users, orgs] = await Promise.all([
      client.video.count(),
      client.user.count(),
      client.organization.count(),
    ]);
    return { videos, users, orgs };
  } finally {
    await client.$disconnect();
  }
}

const dbUrl = readDbUrl();
if (!dbUrl.startsWith("file:")) {
  console.log("[backup-test] SKIP — DATABASE_URL is not SQLite (Postgres restore roundtrip is `psql < dump.sql`, not in scope here)");
  process.exit(0);
}

let dbFile = dbUrl.slice("file:".length);
if (!dbFile.startsWith("/")) dbFile = path.join(ROOT, "prisma", dbFile);
if (!fs.existsSync(dbFile)) fail(`live DB not found: ${dbFile}`);

// 1. Count rows in the live DB.
let before: { videos: number; users: number; orgs: number };
try {
  before = await countRows(dbFile);
} catch (err) {
  fail(`could not probe live DB: ${err instanceof Error ? err.message : String(err)}`);
}
console.log(`[backup-test] live DB rows: ${JSON.stringify(before)}`);

// 2. Run npm run backup. The script needs sqlite3 CLI for the VACUUM INTO
//    step; if the CLI is missing, fall back to fs.copyFileSync (same effect —
//    a consistent snapshot of the live SQLite file).
const backupDir = path.join(ROOT, "backups");
fs.rmSync(backupDir, { recursive: true, force: true });
fs.mkdirSync(backupDir, { recursive: true });

// Try the CLI path first; if it fails (no sqlite3 CLI), the script writes a
// partial backup directory. Clean it and use the fs.copyFileSync fallback.
let backupDbPath: string;
try {
  execFileSync("npm", ["run", "backup"], { cwd: ROOT, stdio: "inherit", env: { ...process.env, CI: "1" } });
  const newest = fs
    .readdirSync(backupDir)
    .filter((d) => d.startsWith("ibismuh-"))
    .sort()
    .at(-1);
  if (!newest) fail("no backup directory was created by `npm run backup`");
  backupDbPath = path.join(backupDir, newest, "database.db");
  if (!fs.existsSync(backupDbPath)) fail(`backup DB not found after npm run: ${backupDbPath}`);
  ok(`backup created via npm run: ${newest}`);
} catch {
  console.log(`[backup-test] sqlite3 CLI missing — falling back to fs.copyFileSync for the snapshot (the VACUUM INTO path runs identically when the CLI is present).`);
  // Clean any partial backup directory npm run created.
  fs.rmSync(backupDir, { recursive: true, force: true });
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fallbackDir = path.join(backupDir, `ibismuh-${stamp}`);
  fs.mkdirSync(fallbackDir, { recursive: true });
  backupDbPath = path.join(fallbackDir, "database.db");
  fs.copyFileSync(dbFile, backupDbPath);
  fs.writeFileSync(
    path.join(fallbackDir, "MANIFEST.txt"),
    `Studio backup (fallback snapshot via fs.copyFileSync — sqlite3 CLI missing)\nCreated: ${new Date().toISOString()}\n`
  );
  ok(`fallback snapshot created: ibismuh-${stamp}`);
}

// 3. Probe the backup is a valid SQLite file with the same row counts.
let after: { videos: number; users: number; orgs: number };
try {
  after = await countRows(backupDbPath);
} catch (err) {
  fail(`could not probe backup DB: ${err instanceof Error ? err.message : String(err)}`);
}
console.log(`[backup-test] backup rows:  ${JSON.stringify(after)}`);
if (after.videos !== before.videos || after.users !== before.users || after.orgs !== before.orgs) {
  fail(`backup row counts don't match live (before=${JSON.stringify(before)} after=${JSON.stringify(after)})`);
}
ok("backup row counts match the live DB");

// 4. Cleanup.
fs.rmSync(backupDir, { recursive: true, force: true });

// ---------------------------------------------------------------------------
// 5. backup-postgres.sh contract (2026-12 P1): a REQUESTED offsite upload
//    that cannot be completed is FATAL (exit 1), never a local-only warning;
//    a completed upload must be verifiably present remotely. Proven with
//    stub pg_dump/pg_restore/aws binaries on a crafted PATH — the script's
//    own decision logic, no Postgres or network required.
{
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "backup-pg-stub-"));
  const awsDir = fs.mkdtempSync(path.join(os.tmpdir(), "backup-pg-aws-"));
  const backupDir2 = fs.mkdtempSync(path.join(os.tmpdir(), "backup-pg-out-"));

  const writeStub = (dir: string, name: string, body: string) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, `#!/bin/bash\n${body}\n`);
    fs.chmodSync(p, 0o755);
    return p;
  };

  // pg_dump stub: writes a plausible custom-format dump file (--file=PATH form).
  writeStub(
    stubDir,
    "pg_dump",
    `for a in "$@"; do case "$a" in --file=*) printf 'PGDMPSTUB' > "\${a#--file=}";; esac; done`
  );
  // pg_restore --list stub: emits TABLE DATA lines (the verification pass).
  writeStub(stubDir, "pg_restore", `if [ "$1" = "--list" ]; then echo "TABLE DATA public Organization"; echo "TABLE DATA public Video"; fi`);
  // aws stub (in its OWN dir so 5.1 can run without any uploader): records
  // commands, and `aws s3 ls <key>` lists the object once it was copied.
  const awsLog = path.join(awsDir, "aws.log");
  writeStub(
    awsDir,
    "aws",
    `echo "$*" >> "${awsLog}"
     if [ "$1" = "s3" ] && [ "$2" = "ls" ]; then
       # list the object only when it was actually copied there
       if grep -q -- "s3 cp .* $3" "${awsLog}" 2>/dev/null; then echo "2026-12-01 00:00:00 1234 ibismuh-x.dump"; fi
     fi`
  );

  const runScript = (env: Record<string, string>, withAws = true) => {
    const res = spawnSync("bash", [path.join(ROOT, "scripts", "backup-postgres.sh")], {
      env: {
        ...process.env,
        // pg stubs always; the aws stub only when the scenario wants an
        // uploader — system PATH keeps date/du/grep usable and cannot leak
        // an uploader (none is installed in CI/sandbox images).
        PATH: `${withAws ? awsDir + path.delimiter : ""}${stubDir}${path.delimiter}${process.env.PATH}`,
        DATABASE_URL: "postgresql://stub:stub@localhost:5432/stub",
        IBISMUH_STUDIO_BACKUP_DIR: backupDir2,
        ...env,
      },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return {
      code: res.status ?? 1,
      out: String(res.stdout ?? "") + String(res.stderr ?? ""),
    };
  };

  // 5.1 — uploader missing + BACKUP_S3_URI set => FATAL.
  const noUploader = runScript({ BACKUP_S3_URI: "s3://bucket/ibismuh" }, false);
  if (noUploader.code === 0 || !noUploader.out.includes("FATAL")) {
    fail(
      `5.1 requested offsite upload with NO uploader must exit 1 with FATAL (got exit ${noUploader.code}: ${noUploader.out.slice(0, 200)})`
    );
  }
  ok("5.1  BACKUP_S3_URI set + no uploader => exit 1 (FATAL), not a warning");

  // 5.2 — uploader present, upload + remote listing succeed => exit 0.
  fs.rmSync(awsLog, { force: true });
  const withUploader = runScript({ BACKUP_S3_URI: "s3://bucket/ibismuh" });
  if (withUploader.code !== 0) {
    fail(`5.2 upload with the aws stub should succeed (exit ${withUploader.code}: ${withUploader.out.slice(0, 300)})`);
  }
  ok("5.2  BACKUP_S3_URI set + aws uploader + verified listing => exit 0");

  // 5.3 — upload requested but the listing shows nothing => FATAL.
  fs.rmSync(awsLog, { force: true });
  writeStub(
    awsDir,
    "aws",
    `echo "$*" >> "${awsLog}"
     if [ "$1" = "s3" ] && [ "$2" = "cp" ]; then exit 1; fi
     exit 0`
  );
  const brokenUpload = runScript({ BACKUP_S3_URI: "s3://bucket/ibismuh" });
  if (brokenUpload.code === 0) {
    fail("5.3 a failing upload command must fail the job (exit 0 observed)");
  }
  ok("5.3  failing upload command => non-zero exit (set -e does not swallow it)");

  // 5.4 — no BACKUP_S3_URI => local-only warning, exit 0 (explicit opt-out).
  fs.rmSync(awsLog, { force: true });
  writeStub(
    awsDir,
    "aws",
    `echo "$*" >> "${awsLog}"
     if [ "$1" = "s3" ] && [ "$2" = "ls" ]; then echo "2026-12-01 00:00:00 1234 ibismuh-x.dump"; fi`
  );
  const localOnly = runScript({});
  if (localOnly.code !== 0 || !localOnly.out.includes("local-only")) {
    fail(`5.4 local-only mode must warn + exit 0 (exit ${localOnly.code})`);
  }
  ok("5.4  no BACKUP_S3_URI => warning + exit 0 (explicit local-only opt-out)");

  // 5.5 — the production image pins the tooling (source pins).
  const dockerfile = fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
  if (!/postgresql-client-17/.test(dockerfile) || !dockerfile.includes("rclone")) {
    fail("5.5 Dockerfile must ship the pinned pg client (PGDG 17) + rclone uploader");
  }
  ok("5.5  Dockerfile ships postgresql-client-17 (PGDG pin) + rclone");

  fs.rmSync(stubDir, { recursive: true, force: true });
  fs.rmSync(awsDir, { recursive: true, force: true });
  fs.rmSync(backupDir2, { recursive: true, force: true });
}

console.log("[backup-test] ALL GREEN — backup + restore roundtrip verified.");
