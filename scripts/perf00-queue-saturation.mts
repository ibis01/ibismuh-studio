/** PERF-00: bounded, synthetic, single-process queue saturation. Not a Story
 * rendering benchmark and not proof of distributed tenant concurrency.
 * Run from a clean installed SQLite checkout: node --import tsx scripts/perf00-queue-saturation.mts
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import net from "node:net";
import { syncBuiltinESMExports } from "node:module";
import type { Job } from "@prisma/client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = fileURLToPath(import.meta.url);
const jobsPerOrg = 5;
const orgCount = 2;
const handlerMs = 400;
const activeCap = 4;
const orgCap = 2;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function refuseExternalConfig(): void {
  const forbiddenMarkers = ["VERCEL", "VERCEL_ENV", "FLY_MACHINE_ID", "FLY_ALLOC_ID", "FLY_APP_NAME"];
  if (forbiddenMarkers.some((key) => Boolean(process.env[key])) ||
    process.env.NODE_ENV === "production" ||
    (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("file:")) ||
    (process.env.IBISMUH_STUDIO_STORAGE_DRIVER && process.env.IBISMUH_STUDIO_STORAGE_DRIVER !== "local")) {
    throw new Error("PERF-00 queue probe refuses deployment, remote database or non-local storage settings");
  }
}

async function probe(work: string): Promise<void> {
  // This branch is only launched with the parent's minimal allowlisted env.
  assert(path.isAbsolute(work));
  assert(path.basename(work).startsWith("perf00-queue-"));
  assert.equal(await realpath(work), work);
  assert.equal(process.env.DATABASE_URL, "file:" + path.join(work, "fixture.db"));
  assert.equal(process.env.IBISMUH_STUDIO_UPLOAD_ROOT, path.join(work, "uploads"));
  assert.equal(process.env.IBISMUH_STUDIO_SCRATCH_ROOT, path.join(work, "scratch"));
  assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER, "local");
  assert.equal(process.env.IBISMUH_STUDIO_MAX_ACTIVE_JOBS, String(activeCap));
  assert.equal(process.env.IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY, String(orgCap));
  // All handlers below are local synthetic waits, not provider or media calls.
  // Guard accidental HTTP/socket transport in this child before importing queue.
  globalThis.fetch = async () => { throw new Error("PERF-00 forbids outbound fetch"); };
  net.Socket.prototype.connect = function () { throw new Error("PERF-00 forbids outbound socket connections"); };
  syncBuiltinESMExports();
  const { createPrisma } = await import("../src/lib/ibismuh/prisma-factory.mjs");
  const { db: runtimeDb } = await import("../src/lib/db.ts");
  const { initQueue, setClaiming, registerJobHandler, createPendingJob, tickQueue, currentJobLease } = await import("../src/lib/ibismuh/queue.ts");
  const db = createPrisma();
  const run = randomUUID().slice(0, 8);
  const tenants: { organizationId: string; userId: string }[] = [];
  const events: { entity: string; startMs: number; endMs?: number }[] = [];
  const ids: string[] = [];
  const perOrg = [0, 0];
  const peakOrg = [0, 0];
  let active = 0;
  let peak = 0;
  let duplicateRejected = false;
  let started = 0;
  try {
    for (let b = 0; b < orgCount; b++) {
      const org = await db.organization.create({ data: { name: `Synthetic queue ${run}-${b}`, slug: `perf00-${run}-${b}` } });
      const user = await db.user.create({ data: { email: `perf00-${run}-${b}@ibismuh.test`, name: "Perf00 Fixture", passwordHash: "pbkdf2$120000$probe$probe" } });
      await db.membership.create({ data: { userId: user.id, organizationId: org.id, role: "owner" } });
      tenants.push({ organizationId: org.id, userId: user.id });
    }
    initQueue("web");
    setClaiming(false);
    registerJobHandler("render", async (entity, payload) => {
      assert(/^org[01]-[0-4]$/.test(entity));
      const fixture = payload as { fixture?: boolean } | null;
      const orgIdx = Number(entity.startsWith("org1"));
      assert.equal(fixture?.fixture, true);
      assert(currentJobLease()?.leaseToken);
      active++;
      perOrg[orgIdx]++;
      peak = Math.max(peak, active);
      peakOrg[orgIdx] = Math.max(peakOrg[orgIdx], perOrg[orgIdx]);
      const event: (typeof events)[number] = { entity, startMs: Date.now() - started };
      events.push(event);
      try { await sleep(handlerMs); } finally {
        active--;
        perOrg[orgIdx]--;
        event.endMs = Date.now() - started;
      }
    });
    for (let i = 0; i < jobsPerOrg; i++) for (let b = 0; b < orgCount; b++) {
      const tenant = tenants[b];
      assert(tenant);
      const input = { ...tenant, kind: "render" as const, entityId: `org${b}-${i}`, payload: { fixture: true }, idempotencyKey: `fixture-${run}-${b}-${i}` };
      const created = await createPendingJob(input);
      ids.push(created.jobId);
      if (i === 0 && b === 0) {
        const duplicate = await createPendingJob(input);
        assert(duplicate.duplicate);
        assert.equal(duplicate.jobId, created.jobId);
        duplicateRejected = true;
      }
    }
    started = Date.now();
    setClaiming(true);
    let maxPending = 0;
    let rows: Job[] = [];
    while (Date.now() - started < 15_000) {
      await tickQueue();
      rows = await db.job.findMany({ where: { id: { in: ids } } });
      maxPending = Math.max(maxPending, rows.filter((r) => r.status === "pending").length);
      if (rows.every((r) => r.status === "done")) break;
      await sleep(100);
    }
    setClaiming(false);
    assert.equal(rows.length, jobsPerOrg * orgCount);
    assert(rows.every((r) => r.status === "done" && r.attempts === 1));
    assert.equal(events.length, rows.length);
    assert.equal(new Set(events.map((e) => e.entity)).size, rows.length);
    assert.equal(peak, activeCap);
    assert.deepEqual(peakOrg, [orgCap, orgCap]);
    assert(maxPending > 0);
    assert(duplicateRejected);
    await writeFile(path.join(work, "result.json"), JSON.stringify({
      schemaVersion: 1,
      scope: "Synthetic handlers on real queue; single process; not Story render or distributed proof",
      status: "pass", jobs: rows.length, completed: rows.filter((r) => r.status === "done").length,
      tenants: orgCount, handlerMs, configuredActiveCap: activeCap, configuredTenantCap: orgCap,
      peakConcurrent: peak, peakPerOrg: peakOrg, maxPending, drainMs: Date.now() - started,
      duplicateRejected, repeatExecutions: events.length - new Set(events.map((e) => e.entity)).size,
      events, providerSpend: 0,
      environment: { node: process.version, cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, memoryBytes: os.totalmem() },
    }, null, 2) + "\n");
  } finally {
    setClaiming(false);
    await db.$disconnect();
    await runtimeDb.$disconnect();
  }
}

async function main(): Promise<void> {
  refuseExternalConfig();
  assert.equal(process.argv.length, 2, "PERF-00 queue requires no user-supplied arguments");
  const work = await realpath(await mkdtemp(path.join(os.tmpdir(), "perf00-queue-")));
  try {
    const env = {
      PATH: process.env.PATH, HOME: work, TMPDIR: work, LANG: "C.UTF-8", NODE_ENV: "production",
      DATABASE_URL: "file:" + path.join(work, "fixture.db"),
      IBISMUH_STUDIO_STORAGE_DRIVER: "local", IBISMUH_STUDIO_UPLOAD_ROOT: path.join(work, "uploads"),
      IBISMUH_STUDIO_SCRATCH_ROOT: path.join(work, "scratch"),
      IBISMUH_STUDIO_MAX_ACTIVE_JOBS: String(activeCap), IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY: String(orgCap),
      CHECKPOINT_DISABLE: "1", PRISMA_HIDE_UPDATE_MESSAGE: "1", NEXT_TELEMETRY_DISABLED: "1",
    };
    const schema = spawnSync(path.join(root, "node_modules", ".bin", "prisma"), ["db", "push", "--schema", "prisma/schema.sqlite.prisma"], { cwd: root, env, encoding: "utf8", timeout: 30_000 });
    if (schema.status !== 0) throw new Error(`Local fixture SQLite bootstrap failed (${schema.status}): ${schema.stderr}`);
    const result = spawnSync(process.execPath, ["--import", "tsx", script, "--isolated-child", work], { cwd: root, env, encoding: "utf8", timeout: 30_000 });
    if (result.status !== 0) throw new Error(`Local queue probe failed (${result.status}): ${result.stderr}`);
    const receipt = await readFile(path.join(work, "result.json"), "utf8");
    const output = path.join(root, "validation", "perf00");
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "queue-saturation.json"), receipt);
    console.log(receipt);
  } finally {
    // Only this invocation's freshly created temp directory is ever removed.
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--isolated-child" && process.argv[3] && process.argv.length === 4) {
  await probe(process.argv[3]);
} else { await main(); }
