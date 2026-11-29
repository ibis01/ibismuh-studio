// Rate-limiter fail-OPEN behavioral proof (Phase 3, task 3-c).
//
//   node --import tsx scripts/test-rate-limit-failopen.mts
//
// shared-rate-limit.ts's law (S102 / P0.4, "FAILURE POSTURE — fail OPEN,
// loudly"): a DB error inside hitSharedBucket degrades to { ok: true } with
// a ONCE-PER-PROCESS warnFailOpen announcement (globalThis
// __ibismuhSharedRateWarned). The existing test-rate-limit.mts pins the
// source shape; this script proves the BEHAVIOR end-to-end:
//
//   1. first call with a dead DB returns ok:true (the damper opens)
//   2. stderr carries the loud fail-open warning — exactly ONCE
//   3. a second call still returns ok:true with NO duplicate warning
//      (the once-per-process flag holds)
//
// THE SEAM (why this works without mocks): the Prisma 7 driver adapter
// (prisma-factory.mjs) constructs the better-sqlite3 client at module load
// but better-sqlite3 opens the database file LAZILY, on the first query.
// A DATABASE_URL pointing into a NONEXISTENT DIRECTORY therefore loads the
// module cleanly and poisons exactly the $queryRaw inside hitSharedBucket —
// the failure surfaces in the limiter's own catch, not at import time.
// The test runs the poison in a SUBPROCESS (node --import tsx --eval) so
// the once-per-process warning flag starts fresh for this run and the
// child's stderr/stdout can be judged in isolation; the parent never
// imports the limiter itself, so its own process state is irrelevant.
// No DB fixtures, no mocking — the real limiter really fails, really
// opens, really warns.

import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

const WARNING_TEXT = "the SHARED limiter is OFF";
const CHILD = `
const mod = await import('./src/lib/ibismuh/shared-rate-limit.ts');
const first = await mod.hitSharedBucket('failopen-probe', 5);
const second = await mod.hitSharedBucket('failopen-probe', 5);
console.log('FAILOPEN-RESULT ' + JSON.stringify({ first, second }));
`;

let failed = false;
const checks: string[] = [];
function ok(cond: unknown, msg: string): asserts cond {
  checks.push(msg);
  console.log(`  ${cond ? "✓" : "✗"} ${msg}`);
  if (!cond) failed = true;
}

async function main(): Promise<void> {
  console.log("◆ shared rate limiter — fail-OPEN behavioral proof (dead DB subprocess)");

  const root = path.resolve(import.meta.dirname, "..");
  const limiter = path.join(root, "src/lib/ibismuh/shared-rate-limit.ts");
  ok(fs.existsSync(limiter), "the limiter module exists (src/lib/ibismuh/shared-rate-limit.ts)");

  // The poisoned DATABASE_URL: a file: URL whose DIRECTORY does not exist —
  // better-sqlite3 cannot open it (SQLITE_CANTOPEN on first connect). A
  // random suffix keeps concurrent runs from colliding on a half-created path.
  const poisonedUrl = `file:/nonexistent/ibismuh-failopen-probe/${Date.now()}-${Math.random().toString(36).slice(2, 8)}/rate-limit.db`;

  const res = spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", CHILD],
    {
      cwd: root,
      env: { ...process.env, DATABASE_URL: poisonedUrl },
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 32 * 1024 * 1024,
    },
  );

  ok(!res.error, `subprocess spawned without error${res.error ? ` (${String(res.error)})` : ""}`);
  if (res.error) return finish();
  ok(res.status === 0, `subprocess exited cleanly (exit=${res.status}${res.signal ? `, signal=${res.signal}` : ""})`);

  const stdout = res.stdout ?? "";
  const stderr = res.stderr ?? "";

  // The child self-reports both decisions as JSON on its last stdout line.
  const marker = stdout.split("\n").find((l) => l.startsWith("FAILOPEN-RESULT "));
  ok(Boolean(marker), "child reported both limiter decisions (FAILOPEN-RESULT marker)");
  let first = { ok: false, retryAfterSec: -1 };
  let second = { ok: false, retryAfterSec: -1 };
  if (marker) {
    try {
      const parsed = JSON.parse(marker.slice("FAILOPEN-RESULT ".length)) as {
        first: { ok: boolean; retryAfterSec: number };
        second: { ok: boolean; retryAfterSec: number };
      };
      first = parsed.first;
      second = parsed.second;
    } catch (e) {
      console.error(`    unparseable FAILOPEN-RESULT payload: ${String(e)}`);
    }
  }
  ok(first.ok === true, `first call with the dead DB fails OPEN: ok=true (got ${JSON.stringify(first)})`);
  ok(second.ok === true, `second call still fails OPEN: ok=true (got ${JSON.stringify(second)})`);

  // The loud announcement — present, ours, and exactly once per process.
  const warnLines = stderr.split("\n").filter((l) => l.includes(WARNING_TEXT));
  ok(warnLines.length === 1, `the fail-open warning appears EXACTLY ONCE on stderr (${warnLines.length} lines matched "${WARNING_TEXT}")`);

  let warnPayload: { msg?: string; mod?: string; err?: { message?: string } } | null = null;
  if (warnLines.length === 1) {
    try {
      warnPayload = JSON.parse(warnLines[0]) as typeof warnPayload;
    } catch {
      // not JSON — payload stays null and the structured checks below fail
    }
  }
  ok(Boolean(warnPayload), "the warning is the structured logger's JSON line (parseable)");
  ok(warnPayload?.mod === "shared-rate-limit", "the warning carries mod=shared-rate-limit (our logger, not a stray error)");
  ok(
    typeof warnPayload?.err?.message === "string" && warnPayload.err.message.length > 0,
    "the warning embeds the underlying DB error (the DB genuinely failed — the ok:true above is the fail-OPEN path, not a healthy pass)",
  );

  // The once-per-process flag: the SECOND call's failure produced no second
  // announcement. Two calls are proven by the two RESULT entries; the count
  // of warning lines is already pinned at exactly 1 — state the law again
  // explicitly so the failure message reads like the contract.
  ok(
    first.ok === true && second.ok === true && warnLines.length === 1,
    "once-per-process: two dead-DB calls, ONE warning (globalThis __ibismuhSharedRateWarned held)",
  );

  finish();

  function finish(): void {
    if (failed) {
      console.error(`\nrate-limit fail-open battery: FAIL (${checks.length} checks)`);
      process.exit(1);
    }
    console.log(`\nrate-limit fail-open battery: PASS (${checks.length} checks)`);
  }
}

main().catch((err) => {
  console.error("[test-rate-limit-failopen] fatal:", err);
  process.exit(1);
});
