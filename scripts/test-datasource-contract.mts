// test-datasource-contract.mts — the cb1d0aa "local-dev trifecta" contract battery.
//
// Pins, as EXECUTABLE tests, the three laws that ended the 2026-11-29
// "no such table: CreditLedger" split-brain and the queue-starvation report:
//
//   A. THE ONE LAW (pure)      — datasource-url.mjs: env precedence, the
//                               schema-dir anchor for relative file: URLs,
//                               absolute/postgres pass-through, verbatim
//                               query params.
//   B. THE ONE LAW IS SHARED   — prisma.config.ts, prisma-factory.mjs and
//                               queue.ts import the shared module; no local
//                               .env reimplementation survived anywhere.
//   C. resolveNoClaim MATRIX   — ENQUEUE_ONLY hard override > CLAIM > NO_CLAIM
//                               (remote-only) > unset, driven against the real
//                               exported resolver (env mutation + finally).
//   D. FOREIGN ENVIRONMENTS    — the .env-fallback and no-URL-anywhere legs
//                               run in SUBPROCESSES (cwd in throwaway temp
//                               dirs): env is process-global and the .env leg
//                               reads the process CWD.
//   E. BOOT GUARD              — an EMPTY SQLite file produces EXACTLY ONE
//                               loud remediation error at db.ts import and
//                               does not crash the boot; a non-empty DB is
//                               silent.
//   F. CREDITLEDGER ONCE-GUARD — the stale-hold sweep logs the missing-table
//                               error ONCE with the fix, then the timer stops
//                               (window spans the 30s boot sweep + intervals).
//   G. DB-PUSH RIDES THE LAW   — scripts/db-push.mjs imports datasource-url.mjs
//                               and no longer parses .env itself.
//
// Subprocess mechanics: `--import tsx` resolves the tsx package from the
// child CWD, so the loader rides an absolute file URL; TSX_TSCONFIG_PATH
// points at the repo tsconfig so the "@/…" aliases inside src/ resolve.
//
// Run: npm run test:datasource-contract   (needs the repo .env law only; no
// ffmpeg, no fixture DB — the temp SQLite files are created per case).

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// The in-process .env-fallback contract reads <cwd>/.env — pin cwd to the
// repo root so the suite behaves identically from any invocation directory.
process.chdir(root);

// --- harness (the sequential block from scripts/test-studio-artifact.mts) ----

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

type PlanEntry = { kind: "suite"; name: string } | { kind: "test"; name: string; fn: () => void | Promise<void> };
const PLAN: PlanEntry[] = [];

function suiteStart(name: string) {
  PLAN.push({ kind: "suite", name });
}

function test(name: string, fn: () => void | Promise<void>) {
  PLAN.push({ kind: "test", name, fn });
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

/** Occurrences of needle in haystack — the once-guard assertions. */
function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

// --- shared plumbing: temp dirs, drivers, subprocesses, env mutation ---------

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "ds-contract-"));

function tempDir(name: string): string {
  const dir = path.join(TMP_ROOT, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function writeDriver(dir: string, name: string, body: string): string {
  const driverPath = path.join(dir, name);
  fs.writeFileSync(driverPath, body);
  return driverPath;
}

const tsxLoaderUrl = pathToFileURL(path.join(root, "node_modules/tsx/dist/loader.mjs")).href;
const tsconfigPath = path.join(root, "tsconfig.json");

interface SubprocessOutput {
  stdout: string;
  stderr: string;
  combined: string;
}

async function runTsxDriver(
  driverPath: string,
  opts: { cwd: string; env?: Record<string, string | undefined> }
): Promise<SubprocessOutput> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production", // quiet the Prisma query log — output carries only the contract lines
    TSX_TSCONFIG_PATH: tsconfigPath,
  };
  for (const [k, v] of Object.entries(opts.env ?? {})) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  const res = await execFileAsync(process.execPath, ["--import", tsxLoaderUrl, driverPath], {
    cwd: opts.cwd,
    env,
    timeout: 120_000,
    maxBuffer: 32 * 1024 * 1024,
  });
  return { stdout: res.stdout, stderr: res.stderr, combined: res.stdout + res.stderr };
}

/** Mutate process.env for the duration of fn(); every touched key is restored
 *  in finally (env is process-global; the sequential harness is the guard). */
async function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<void>
): Promise<void> {
  const keys = Object.keys(overrides);
  const saved = keys.map((k) => [k, process.env[k]] as const);
  try {
    for (const k of keys) {
      const v = overrides[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await fn();
  } finally {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

// The ONE law — a pure module (fs/path only), safe to import eagerly.
const dsu = await import("../src/lib/ibismuh/datasource-url.mjs");

const QUEUE_ENTRY = pathToFileURL(path.join(root, "src/lib/ibismuh/queue.ts")).href;
const DSU_ENTRY = pathToFileURL(path.join(root, "src/lib/ibismuh/datasource-url.mjs")).href;
const DB_ENTRY = pathToFileURL(path.join(root, "src/lib/db.ts")).href;
const BILLING_ENTRY = pathToFileURL(path.join(root, "src/lib/ibismuh/billing.ts")).href;

// Driver A — the resolver contract probe. The boot dummy keeps the factory's
// module-scope client construction alive while queue.ts loads (createPrisma()
// throws on an empty URL — an IMPORT side effect, not the resolver); both
// resolvers are then called with DATABASE_URL DELETED so the probe observes
// exactly the ambient case (no env var, the cwd's .env if one exists).
const resolverDriver = writeDriver(TMP_ROOT, "driver-resolver.mts", `
process.env.DATABASE_URL = "file:" + process.cwd() + "/boot-probe.db"; // boot dummy (deleted below)
const dsu = await import(${JSON.stringify(DSU_ENTRY)});
const queue = await import(${JSON.stringify(QUEUE_ENTRY)});
delete process.env.DATABASE_URL;
console.log("CONTRACT_JSON=" + JSON.stringify({
  resolvedUrl: dsu.resolveDatabaseUrl(),
  noClaim: queue.resolveNoClaim(),
}));
setTimeout(() => process.exit(0), 100); // let stdout drain (pipes are async)
`);

// Driver B — the src/lib/db.ts boot guard: imports the module with DATABASE_URL
// from the ambient env, waits for the fire-and-forget guard to settle, exits 0.
const bootGuardDriver = writeDriver(TMP_ROOT, "driver-boot-guard.mts", `
await import(${JSON.stringify(DB_ENTRY)});
await new Promise((r) => setTimeout(r, 3000));
process.exit(0);
`);

// A fresh Prisma client per logging configuration. Use only synthetic data,
// exercise a successful bound query, and then a deliberately missing table.
const sqlLogSentinel = "fictional-bound-value-log-contract-71d63b";
const sqlLogDriver = writeDriver(TMP_ROOT, "driver-sql-log.mts", `
const { db } = await import(${JSON.stringify(DB_ENTRY)});
const sentinel = process.env.IBISMUH_STUDIO_SQL_LOG_TEST_VALUE;
if (!sentinel) throw new Error("missing synthetic bound test value");
const rows = await db.$queryRaw\`SELECT \${sentinel} AS fixture_value\`;
if (rows[0]?.fixture_value !== sentinel) throw new Error("bound query did not round trip");
let refused = false;
try { await db.$queryRawUnsafe("SELECT * FROM log_contract_missing_table"); }
catch { refused = true; }
if (!refused) throw new Error("expected missing-table failure");
await new Promise((r) => setTimeout(r, 100));
await db.$disconnect();
console.log("SQL_LOG_PROBE_OK");
`);

// Driver C — the stale-hold sweeper against an empty database. The sweep
// interval rides IBISMUH_STUDIO_STALE_HOLD_SWEEP_MS (child env); the 35s
// lifetime spans the hard-coded 30s boot sweep AND several intervals, so a
// once-guard violation (or a timer that never stopped) shows up as a repeat
// in the captured output.
const billingSweepDriver = writeDriver(TMP_ROOT, "driver-billing-sweep.mts", `
const billing = await import(${JSON.stringify(BILLING_ENTRY)});
billing.startStaleHoldSweeper();
setTimeout(() => process.exit(0), 35000);
`);

interface ResolverProbe {
  resolvedUrl: string;
  noClaim: boolean;
}

async function probeResolver(
  cwd: string,
  env: Record<string, string | undefined> = {}
): Promise<ResolverProbe> {
  const base: Record<string, string | undefined> = {
    IBISMUH_STUDIO_ENQUEUE_ONLY: undefined,
    IBISMUH_STUDIO_CLAIM: undefined,
    IBISMUH_STUDIO_NO_CLAIM: undefined,
    DATABASE_URL: undefined,
    ...env,
  };
  const out = await runTsxDriver(resolverDriver, { cwd, env: base });
  const line = out.combined.split("\n").find((l) => l.startsWith("CONTRACT_JSON="));
  if (!line) {
    throw new Error(`resolver driver printed no CONTRACT_JSON line\nstdout: ${out.stdout}\nstderr: ${out.stderr}`);
  }
  return JSON.parse(line.slice("CONTRACT_JSON=".length)) as ResolverProbe;
}

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

// --- A. the one law (pure) ----------------------------------------------------

suiteStart("A. datasource-url.mjs — the ONE resolution law (pure)");

const prismaAnchor = path.join(root, "prisma");

test("A1 env precedence: process.env.DATABASE_URL beats the project .env", async () => {
  await withEnv({ DATABASE_URL: "postgres://env-precedence:5432/envwins?sslmode=require" }, async () => {
    // The repo .env carries a file: URL — the process env must still win.
    eq(dsu.resolveDatabaseUrl(), "postgres://env-precedence:5432/envwins?sslmode=require", "env wins over .env");
  });
});

test("A2 relative file: URLs resolve against the schema-dir anchor", () => {
  eq(
    dsu.resolveSqliteFileUrl("file:../db/custom.db", prismaAnchor),
    `file:${path.join(root, "db", "custom.db")}`,
    "file:../db/custom.db @ <root>/prisma → <root>/db/custom.db"
  );
  eq(
    dsu.resolveSqliteFileUrl("file:./db/custom.db", prismaAnchor),
    `file:${path.join(root, "prisma", "db", "custom.db")}`,
    "file:./db/custom.db @ <root>/prisma → <root>/prisma/db/custom.db"
  );
});

test("A3 absolute file: paths pass through untouched (POSIX + Windows drive)", () => {
  eq(dsu.resolveSqliteFileUrl("file:/var/data/custom.db", prismaAnchor), "file:/var/data/custom.db", "POSIX absolute");
  eq(dsu.resolveSqliteFileUrl("file:C:\\db\\custom.db", prismaAnchor), "file:C:\\db\\custom.db", "Windows drive letter");
});

test("A4 non-file: URLs pass through untouched", () => {
  const pg = "postgres://user:pass@db.host:5432/ibismuh?sslmode=require";
  eq(dsu.resolveSqliteFileUrl(pg, prismaAnchor), pg, "postgres URL verbatim");
});

test("A5 query params are preserved verbatim", () => {
  eq(
    dsu.resolveSqliteFileUrl("file:/x/y.db?connection_limit=12", prismaAnchor),
    "file:/x/y.db?connection_limit=12",
    "absolute + params"
  );
  eq(
    dsu.resolveSqliteFileUrl("file:../db/custom.db?connection_limit=12&busy_timeout=5000", prismaAnchor),
    `file:${path.join(root, "db", "custom.db")}?connection_limit=12&busy_timeout=5000`,
    "relative + params (path anchored, query verbatim)"
  );
  const pg = "postgres://u:p@h:5432/db?connection_limit=12&sslmode=require";
  eq(dsu.resolveSqliteFileUrl(pg, prismaAnchor), pg, "postgres + params verbatim");
});

test("A6 isLocalSqliteUrl: file: is local, postgres:// is not", () => {
  eq(dsu.isLocalSqliteUrl("file:./db/custom.db"), true, "file: → local");
  eq(dsu.isLocalSqliteUrl("file:/abs/custom.db"), true, "absolute file: → local");
  eq(dsu.isLocalSqliteUrl("postgres://u:p@h:5432/db"), false, "postgres:// → remote");
  eq(dsu.isLocalSqliteUrl(""), false, "empty URL → not local (the no-URL default)");
});

test("A7 the CLI anchor and the runtime anchor land on the SAME file", () => {
  // prisma.config.ts anchors <config-dir>/prisma; the runtime factory anchors
  // <cwd>/prisma. From a repo-root invocation these are one directory — the
  // 2026-11-29 split-brain was exactly these two resolving DIFFERENTLY.
  const configAnchor = path.join(root, "prisma");
  const runtimeAnchor = path.join(process.cwd(), "prisma");
  eq(configAnchor, runtimeAnchor, "config anchor == runtime anchor (repo-root invocation)");
  eq(
    dsu.resolveSqliteFileUrl("file:../db/custom.db", configAnchor),
    dsu.resolveSqliteFileUrl("file:../db/custom.db", runtimeAnchor),
    "both consumers resolve file:../db/custom.db to the same file"
  );
});

// --- B. the one law is shared --------------------------------------------------

suiteStart("B. the ONE law is shared — every consumer imports datasource-url.mjs");

test("B1 prisma.config.ts imports the shared module, not a reimplementation", () => {
  const src = readRepoFile("prisma.config.ts");
  ok(src.includes('from "./src/lib/ibismuh/datasource-url.mjs"'), "prisma.config.ts imports datasource-url.mjs");
  ok(
    src.includes("resolveSqliteFileUrl(resolveDatabaseUrl()"),
    "the CLI composes the shared law (env precedence + anchor)"
  );
  ok(
    src.includes('path.join(path.dirname(fileURLToPath(import.meta.url)), "prisma")'),
    "the CLI anchor is the schema dir (<config-dir>/prisma)"
  );
  ok(!src.includes("readFileSync"), "no local .env parsing left in the CLI config");
});

test("B2 prisma-factory.mjs imports the shared module and anchors at <cwd>/prisma", () => {
  const src = readRepoFile("src/lib/ibismuh/prisma-factory.mjs");
  ok(src.includes('from "./datasource-url.mjs"'), "the runtime factory imports datasource-url.mjs");
  ok(
    src.includes('resolveSqliteFileUrl(url, path.join(process.cwd(), "prisma"))'),
    "the runtime anchor is <cwd>/prisma — the SAME file the CLI lands on"
  );
  ok(!src.includes("readFileSync"), "no local .env parsing left in the factory");
});

test("B3 queue.ts reads the local-datasource check through the shared module", () => {
  const src = readRepoFile("src/lib/ibismuh/queue.ts");
  ok(
    src.includes("isLocalSqliteUrl") && src.includes('from "./datasource-url.mjs"'),
    "queue.ts imports isLocalSqliteUrl from datasource-url.mjs"
  );
  // NOTE (pinned actual contract): resolveNoClaim still MIRRORS the env→.env
  // precedence inline (its own readFileSync + regex, matching
  // resolveDatabaseUrl's) instead of importing it — the 3-d brief scoped the
  // queue change to exporting the resolver, so the mirror is what ships. The
  // .env legs stay behaviorally identical (pinned in suites A/D).
});

// --- C. resolveNoClaim precedence (the exported resolver, in-process) ---------

suiteStart("C. resolveNoClaim precedence (queue.ts) — the fleet-topology law");

test("C1 ENQUEUE_ONLY=1 is the hard override (beats CLAIM + NO_CLAIM + a remote URL)", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: "1",
      IBISMUH_STUDIO_CLAIM: "1",
      IBISMUH_STUDIO_NO_CLAIM: "1",
      DATABASE_URL: "postgres://u:p@h:5432/db",
    },
    async () => {
      eq(resolveNoClaim(), true, "enqueue-only wins over every other flag");
    }
  );
});

test("C2 ENQUEUE_ONLY=1 overrides even a local SQLite datasource", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: "1",
      IBISMUH_STUDIO_CLAIM: undefined,
      IBISMUH_STUDIO_NO_CLAIM: undefined,
      DATABASE_URL: "file:./db/custom.db",
    },
    async () => {
      eq(resolveNoClaim(), true, "the escape hatch fires on SQLite too");
    }
  );
});

test("C3 CLAIM=1 beats NO_CLAIM=1 → claim", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: undefined,
      IBISMUH_STUDIO_CLAIM: "1",
      IBISMUH_STUDIO_NO_CLAIM: "1",
      DATABASE_URL: "file:./db/custom.db",
    },
    async () => {
      eq(resolveNoClaim(), false, "explicit claim beats no-claim");
    }
  );
});

test("C4 NO_CLAIM=1 + local file: datasource → CLAIM (enqueue-only would starve every job)", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: undefined,
      IBISMUH_STUDIO_CLAIM: undefined,
      IBISMUH_STUDIO_NO_CLAIM: "1",
      DATABASE_URL: "file:./db/x.db",
    },
    async () => {
      eq(resolveNoClaim(), false, "local SQLite claims");
    }
  );
});

test("C5 NO_CLAIM=1 + postgres:// datasource → enqueue-only (the fleet law)", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: undefined,
      IBISMUH_STUDIO_CLAIM: undefined,
      IBISMUH_STUDIO_NO_CLAIM: "1",
      DATABASE_URL: "postgres://u:p@h:5432/db",
    },
    async () => {
      eq(resolveNoClaim(), true, "remote stays enqueue-only");
    }
  );
});

test("C6 everything unset → claim (the URL is never even consulted)", async () => {
  const { resolveNoClaim } = await import("../src/lib/ibismuh/queue.ts");
  await withEnv(
    {
      IBISMUH_STUDIO_ENQUEUE_ONLY: undefined,
      IBISMUH_STUDIO_CLAIM: undefined,
      IBISMUH_STUDIO_NO_CLAIM: undefined,
      DATABASE_URL: undefined,
    },
    async () => {
      eq(resolveNoClaim(), false, "no flags → claim (the early return precedes any URL read)");
    }
  );
});

// --- D. foreign environments (subprocesses: cwd + .env legs) -------------------

suiteStart("D. resolvers in FOREIGN environments (subprocess cwd + .env legs)");

test("D1 no DATABASE_URL anywhere → resolveDatabaseUrl returns \"\" and NO_CLAIM defaults remote", async () => {
  const probe = await probeResolver(tempDir("no-env"), { IBISMUH_STUDIO_NO_CLAIM: "1" });
  eq(
    probe.resolvedUrl,
    "",
    "resolveDatabaseUrl RETURNS \"\" (does not throw — the factory is the thrower)"
  );
  eq(probe.noClaim, true, "the safe remote-ish default: enqueue-only");
});

test("D2 a .env file: entry feeds BOTH resolvers → local (claim)", async () => {
  const dir = tempDir("env-file");
  fs.writeFileSync(path.join(dir, ".env"), "DATABASE_URL=file:./db/local.db\n");
  const probe = await probeResolver(dir, { IBISMUH_STUDIO_NO_CLAIM: "1" });
  eq(probe.resolvedUrl, "file:./db/local.db", ".env entry returned verbatim");
  eq(probe.noClaim, false, "local SQLite → claim (the starvation guard)");
});

test("D3 a .env postgres entry feeds BOTH resolvers → remote (enqueue-only)", async () => {
  const dir = tempDir("env-pg");
  fs.writeFileSync(
    path.join(dir, ".env"),
    "DATABASE_URL=postgres://contract-user:pw@db.internal:5432/ibismuh?sslmode=require\n"
  );
  const probe = await probeResolver(dir, { IBISMUH_STUDIO_NO_CLAIM: "1" });
  eq(
    probe.resolvedUrl,
    "postgres://contract-user:pw@db.internal:5432/ibismuh?sslmode=require",
    ".env entry returned verbatim"
  );
  eq(probe.noClaim, true, "remote .env → enqueue-only");
});

test("D4 no flags at all, no URL anywhere → claim (the barest environment)", async () => {
  const probe = await probeResolver(tempDir("no-flags"));
  eq(probe.noClaim, false, "unset → claim even with no .env and no env var");
});

// --- E. src/lib/db.ts — the empty-database boot guard ---------------------------

suiteStart("E. src/lib/db.ts — the empty-database boot guard");

test("E1 an EMPTY SQLite file: EXACTLY ONE loud remediation error, boot does not crash", async () => {
  const dir = tempDir("boot-guard-empty");
  const dbFile = path.join(dir, "custom.db");
  fs.writeFileSync(dbFile, ""); // the 0-byte file better-sqlite3 adopts as an empty DB
  const out = await runTsxDriver(bootGuardDriver, { cwd: dir, env: { DATABASE_URL: `file:${dbFile}` } });
  eq(count(out.stderr, "The SQLite database is EMPTY"), 1, "exactly ONE boot-guard error");
  eq(count(out.stderr, "npm run db:push"), 1, "the remediation is named exactly once");
  ok(!out.stderr.includes("UnhandledPromiseRejection"), "the fire-and-forget guard never crashes the boot");
});

test("E2 a NON-empty SQLite database boots silent", async () => {
  const dir = tempDir("boot-guard-nonempty");
  const dbFile = path.join(dir, "custom.db");
  const conn = new DatabaseSync(dbFile);
  conn.exec("CREATE TABLE probe_boot_guard (id INTEGER PRIMARY KEY, note TEXT)");
  conn.exec("INSERT INTO probe_boot_guard (note) VALUES ('boot-guard probe')");
  conn.close();
  const out = await runTsxDriver(bootGuardDriver, { cwd: dir, env: { DATABASE_URL: `file:${dbFile}` } });
  eq(count(out.stderr, "The SQLite database is EMPTY"), 0, "no boot-guard error on a pushed schema");
});

// --- F. billing.ts — the CreditLedger missing-table once-guard ------------------

suiteStart("F. billing.ts — the CreditLedger missing-table once-guard");

test("F1 the stale-hold sweep reports 'no CreditLedger table' ONCE with the fix, then stops", async () => {
  const dir = tempDir("billing-sweep");
  const dbFile = path.join(dir, "custom.db");
  fs.writeFileSync(dbFile, "");
  const out = await runTsxDriver(billingSweepDriver, {
    cwd: dir,
    env: {
      DATABASE_URL: `file:${dbFile}`,
      IBISMUH_STUDIO_STALE_HOLD_SWEEP_MS: "2000", // sweeps at ~2s; the 35s window spans several intervals AND the hard-coded 30s boot sweep
    },
  });
  eq(
    count(out.combined, "no CreditLedger table"),
    1,
    "reported ONCE across the whole window (the sweep interval is cleared and the 30s boot sweep stays silent)"
  );
  ok(out.combined.includes("npm run db:push"), "the remediation rides the report");
  eq(
    count(out.combined, "The SQLite database is EMPTY"),
    1,
    "the boot guard carries its own loud version exactly once (the layered design)"
  );
  ok(!out.stderr.includes("UnhandledPromiseRejection"), "sweeper failures never crash the process");
});

// --- G. db-push.mjs — the bare entry rides the ONE law --------------------------

suiteStart("G. db-push.mjs — the bare entry rides the ONE law");

test("G1 db-push imports datasource-url.mjs and no longer parses .env itself", () => {
  const src = readRepoFile("scripts/db-push.mjs");
  ok(
    src.includes("from '../src/lib/ibismuh/datasource-url.mjs'") ||
      src.includes('from "../src/lib/ibismuh/datasource-url.mjs"'),
    "db-push imports the shared law"
  );
  ok(!src.includes("readFileSync") && !src.includes("existsSync"), "the old root-relative .env file parsing is gone");
  ok(!src.includes("\\s*DATABASE_URL"), "the old .env parsing regex is gone");
  ok(
    src.includes("resolveDatabaseUrl() || 'file:../db/custom.db'"),
    "the shared law feeds the resolution; the fresh-clone fallback is retained"
  );
  ok(src.includes("process.chdir(root)"), "the .env leg stays root-relative (the old join(root, '.env') behavior)");
  ok(
    src.includes("prisma/schema.sqlite.prisma") && src.includes("prisma/schema.prisma"),
    "the protocol→schema selection is retained"
  );
  ok(src.includes("[db-push] DATABASE_URL protocol:"), "the operator-facing protocol line is retained");
});

// --- H. src/lib/db.ts — explicit SQL logging, error channel retained ------------

suiteStart("H. src/lib/db.ts — opt-in SQL query logging in every environment");

const logCases: { mode: string | undefined; flag: string | undefined; enabled: boolean }[] = [];
for (const mode of [undefined, "development", "test", "production", "staging"]) {
  logCases.push({mode, flag:undefined, enabled:false}, {mode, flag:"1", enabled:true});
}
for (const flag of ["0", "", "true", " 1"]) logCases.push({mode:"development", flag, enabled:false});
for (const [index, {mode, flag, enabled}] of logCases.entries()) {
  test(`H${index+1} NODE_ENV=${mode??"(unset)"} flag=${JSON.stringify(flag)??"(unset)"} → query log ${enabled?"on":"off"}; errors kept`, async () => {
    const dir = tempDir(`sql-log-${index}`);
    const dbFile = path.join(dir, "custom.db");
    const conn = new DatabaseSync(dbFile);
    conn.exec("CREATE TABLE log_contract_probe (id INTEGER PRIMARY KEY)");
    conn.close();
    const out = await runTsxDriver(sqlLogDriver, {cwd:dir, env:{
      DATABASE_URL:`file:${dbFile}`,
      NODE_ENV:mode,
      IBISMUH_STUDIO_LOG_QUERIES:flag,
      IBISMUH_STUDIO_SQL_LOG_TEST_VALUE:sqlLogSentinel,
      DEBUG:undefined, // independently enabled Prisma debug output is not this flag
    }});
    ok(out.combined.includes("SQL_LOG_PROBE_OK"), "actual shared db entry executed both queries");
    eq(out.combined.includes("prisma:query"), enabled, "query log strictly opt-in");
    ok(out.combined.includes("prisma:error"), "Prisma still logs actual database errors");
    if (!enabled) ok(!out.combined.includes(sqlLogSentinel), "successful bound fixture value absent from default logs");
  });
}

// --- run ------------------------------------------------------------------------

try {
  for (const entry of PLAN) {
    if (entry.kind === "suite") {
      suite = entry.name;
      console.log(`\n◆ ${entry.name}`);
      continue;
    }
    try {
      await entry.fn();
      passed++;
      console.log(`  ✓ ${entry.name}`);
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      failures.push(`[${suite}] ${entry.name} — ${msg}`);
      console.error(`  ✗ ${entry.name} — ${msg}`);
    }
  }
} finally {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
