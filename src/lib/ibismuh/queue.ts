// Durable job queue (Stage 3, T-3.5).
//
// Replaces the fire-and-forget `void fn()` execution model with a DB-backed
// queue: jobs are claimed atomically, retried with exponential backoff,
// cancellable across processes, capped per organization, and re-enqueued
// after a process death when their kind can be rebuilt from DB state.
//
// Why DB-backed instead of Redis/BullMQ (the roadmap's production choice):
// this deployment runs without Redis. The claim primitive is an atomic
// `UPDATE ... WHERE status = 'pending'` which is correct on SQLite AND
// Postgres, so the semantics below are real, not simulated:
//   * durability      — a claimed job's row survives any crash
//   * retries         — attempts + maxAttempts + nextRunAt backoff
//   * cancellation    — cancelRequested is a DB flag every process sees
//   * fairness        — one claim scan ordered by nextRunAt
//   * per-org caps    — heavy ffmpeg kinds capped per organization
//   * restart resume  — boot recovery re-enqueues handler-registered kinds
// The QueueDriver seam (claim/complete/fail) stays one interface wide so a
// BullMQ driver can replace the SQL when infrastructure is provisioned.
//
// S100 / P0.2 — the claim is now a RENEWABLE LEASE with a FENCING TOKEN
// (docs/production-readiness.md, gate P0.2): every claim stamps leaseToken
// (monotonic per job) + leaseExpiresAt; the executing process renews at
// TTL/3; any process may reap expired leases back to pending — bumping the
// token; and EVERY terminal write is conditional on the current token, so a
// worker that lost its lease physically cannot overwrite the newer claimant
// — its results are discarded. Cross-process recovery no longer depends on
// same-host pid checks (those remain only as the boot-recovery shortcut for
// pre-lease legacy rows).

import { rawDatabase } from "./raw-db/queue-recovery";
import { isPermanentFailure } from "./permanent-failure";
import { db } from "./tenant-db";
import { withCtx, withCtxNull, type TenantCtx } from "./tenant";
import { errorText } from "@/lib/ibismuh/redact";
import { log } from "./log";
import { JobCancelledError, requestCancel, runWithCancelKey } from "./cancel";
import { AsyncLocalStorage } from "node:async_hooks";
import type { JobKind } from "./jobs";
import { HEAVY_JOB_KINDS } from "./video-lanes";
import type { Prisma } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";
import { isLocalSqliteUrl, resolveDatabaseUrl } from "./datasource-url.mjs";
import { failpointCheck } from "./failpoints";

// ---------------------------------------------------------------------------
// Configuration

/** Tick cadence — how often the claim scan runs. */
export const QUEUE_TICK_MS = 1_000;
/** Claims per tick (bounded so one hot loop can't starve the event loop). */
const CLAIM_BATCH = 4;
/**
 * Max concurrently EXECUTING jobs in this process. ffmpeg stages are also
 * gated per-org (below); this cap protects the process itself.
 */
const MAX_ACTIVE_PER_PROCESS = Number(process.env.IBISMUH_STUDIO_MAX_ACTIVE_JOBS ?? 8);
/** Heavy ffmpeg kinds subject to the per-organization cap. S67: whiteboard
 *  joins — chromium + ffmpeg is the same CPU/RAM class (design §3.2).
 *  P1 — the list is DECLARED in video-lanes.ts (the lane registry): the
 *  graphics engine lane joins its siblings instead of silently bypassing
 *  the cap, and a new engine lane edits one table, not a queue literal. */
const HEAVY_KINDS: readonly JobKind[] = HEAVY_JOB_KINDS as readonly JobKind[];
/** Per-org concurrent heavy jobs (ffmpeg is CPU/RAM bound). */
const configuredHeavyCap = Number(process.env.IBISMUH_STUDIO_MAX_RENDER_CONCURRENCY ?? 2);
const MAX_HEAVY_PER_ORG = Number.isSafeInteger(configuredHeavyCap) && configuredHeavyCap >= 0 ? configuredHeavyCap : 0;
/** Retry backoff: 30s, 60s, 120s … capped at 10 min, +0–2s jitter. */
const BACKOFF_BASE_MS = 30_000;
const BACKOFF_CAP_MS = 10 * 60_000;
/**
 * Claim attempts allowed before a job sticks as "failed". Note the AI call
 * layer already retries transient 500s internally (budget.ts withRetry ×3) —
 * queue attempts are for whole-job re-runs (e.g. process death mid-stage).
 * script = 1 because runScriptJob carries its own 6-round storm patience;
 * queue-level retries would multiply 2.5h into 7.5h. voiceover / variants /
 * poses = 1 for the same reason — they are multi-call AI stages whose calls
 * already retry internally, and a whole-job re-run re-pays every call.
 */
const MAX_ATTEMPTS_BY_KIND: Partial<Record<JobKind, number>> = {
  script: 1,
  research: 2,
  stock: 2,
  voiceover: 1,
  variants: 1,
  poses: 1,
  // Stage 5 — the director pass and continuity check are single LLM/VLM
  // stages whose calls already retry internally (budget.ts withRetry);
  // a whole-job re-run would re-pay every call.
  director: 1,
  continuity: 1,
  // Explicit model direction: never repeat a whole inference on queue recovery.
  "studio-slide-direction": 1,
};
const DEFAULT_MAX_ATTEMPTS = 2;

/**
 * S100 / P0.2 — the lease. A claim is a LEASE, not ownership: the executor
 * must renew it (every LEASE_RENEW_MS = TTL/3) or any process may reap the
 * row once the deadline passes, bump the fencing token, and re-run the job.
 * A missed renewal must NOT lose the lease — renewal sits strictly inside
 * the TTL with three chances before expiry at the default cadence.
 */
export const LEASE_TTL_MS = Number(process.env.IBISMUH_STUDIO_LEASE_TTL_MS ?? 90_000);
export const LEASE_RENEW_MS = Math.max(5_000, Math.floor(LEASE_TTL_MS / 3));

/** S100/P1 (2026-12) — thrown by lease-fenced side effects (render artifact
 *  publication, final video-metadata writes) when the lease was lost before
 *  the effect landed. The executor maps it to a RETRY outcome; the fenced
 *  terminal write then discards it when the newer claimant already owns the
 *  row. A stale worker must never publish over a retry's artifact or write
 *  stale final metadata. */
export class LeaseLostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaseLostError";
  }
}

// S100/P1 (2026-12) — the lease context of the job whose body is executing
// on this async chain. Handlers (and everything they call — renderVideo, the
// metadata writes) read it via currentJobLease() and fence their terminal
// side effects: a queued final publishes attempt-specifically and promotes
// only while the lease is still held. Direct (non-queued) callers see null
// and keep the unfenced fast path — a preview is not a certified final.
const jobLeaseStorage = new AsyncLocalStorage<{ jobId: string; leaseToken: number }>();

/** The lease of the currently-executing job body, or null outside a job. */
export function currentJobLease(): { jobId: string; leaseToken: number } | null {
  return jobLeaseStorage.getStore() ?? null;
}

/** Run `fn` with a job-lease context. The executor uses this for job bodies;
 *  tests use it to simulate one deterministically. */
export function runWithJobLease<T>(
  jobId: string,
  leaseToken: number,
  fn: () => Promise<T>
): Promise<T> {
  return jobLeaseStorage.run({ jobId, leaseToken }, fn);
}

// ---------------------------------------------------------------------------
// State (globalThis so Next.js HMR reloads keep sharing it)

interface QueuedClosure {
  fn: () => Promise<void>;
  /** Tenant ctx captured at enqueue time — ALS does NOT survive deferred
   *  invocation, so the queue re-enters it explicitly before running fn. */
  ctx: TenantCtx | null;
  registeredAt: number;
}

interface QueueState {
  closures: Map<string, QueuedClosure>; // jobId -> closure (this process only)
  timer: NodeJS.Timeout | null;
  ticking: boolean;
  active: number; // executing in THIS process
  workerId: string; // "<role>:<pid>:<bootTs>"
  role: "web" | "worker";
  /** enqueueOnly mode — web dynamos in a dedicated-worker topology. */
  noClaim: boolean;
  cancelWatchers: Map<string, NodeJS.Timeout>; // jobId -> cancel poll interval
}

const g = globalThis as typeof globalThis & { __ibismuhQueue?: QueueState };

/**
 * Resolve enqueue-only mode at boot. The flag's REAL concern is FLEET
 * topology: a web process must not steal jobs from dedicated workers sharing
 * the SAME remote production database (Fly web+worker, the docker-compose
 * smoke). A LOCAL SQLite `file:` database has no fleet — no other process can
 * ever claim its rows — so enqueue-only there starves every background job
 * FOREVER: storyboard/render/voiceover rows sit pending while the dev server
 * "runs" and the UI polls a job that nothing will ever execute. That
 * starvation was the engine behind the 2026-11-29 "storyboard needs multiple
 * reloads before generate video appears" local-dev report (a stale
 * IBISMUH_STUDIO_NO_CLAIM=1 — written back when local dev pointed at the
 * PRODUCTION Postgres — survived into the local-SQLite setup).
 *
 * Resolution order (first match wins):
 *   IBISMUH_STUDIO_ENQUEUE_ONLY=1  → never claim (hard override; the escape
 *                                    hatch for exotic SQLite topologies)
 *   IBISMUH_STUDIO_CLAIM=1         → always claim (explicit override)
 *   IBISMUH_STUDIO_NO_CLAIM=1      → enqueue-only on remote datasources
 *                                    (postgres://…); CLAIM on a local file:
 *                                    database, where starvation is the only
 *                                    possible outcome
 *   unset                          → claim
 *
 * DATABASE_URL resolution mirrors the datasource-url.mjs law: process env
 * first, then the project .env (npm scripts / next dev run from the root).
 *
 * Exported for the datasource contract suite (scripts/test-datasource-
 * contract.mts) so the FULL precedence matrix is pinned against the real
 * resolver. The function re-reads env on every call — no caching — so tests
 * may mutate process.env around a call; the module-level wiring below
 * (`noClaim: resolveNoClaim()`) caches ONCE at boot, which is the boot
 * contract, not a caching law.
 */
export function resolveNoClaim(): boolean {
  if (process.env.IBISMUH_STUDIO_ENQUEUE_ONLY === "1") return true;
  if (process.env.IBISMUH_STUDIO_CLAIM === "1") return false;
  if (process.env.IBISMUH_STUDIO_NO_CLAIM !== "1") return false;
  let url = (process.env.DATABASE_URL ?? "").trim();
  if (!url) {
    try {
      const envText = fs.readFileSync(path.join(process.cwd(), ".env"), "utf8");
      url = (envText.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m)?.[1] ?? "").trim();
    } catch {
      /* no .env — treat as remote (the safe direction for the guard) */
    }
  }
  return !isLocalSqliteUrl(url);
}

const state: QueueState = (g.__ibismuhQueue ??= {
  closures: new Map(),
  timer: null,
  ticking: false,
  active: 0,
  workerId: "web:0:0",
  role: "web",
  noClaim: resolveNoClaim(),
  cancelWatchers: new Map(),
});

/** Bounded closure registry — stale entries (job finished elsewhere) evict. */
const MAX_CLOSURES = 300;

export function initQueue(role: "web" | "worker" = "web"): void {
  state.role = role;
  state.workerId = `${role}:${process.pid}:${Date.now().toString(36)}`;
  startQueueLoop();
}

/**
 * Pause/resume claiming in THIS process (in-flight jobs still finish).
 * Test harnesses use it to hand the queue over to a spawned worker; a real
 * deployment achieves the same with IBISMUH_STUDIO_NO_CLAIM=1 at boot.
 */
export function setClaiming(enabled: boolean): void {
  state.noClaim = !enabled;
}

export function queueWorkerId(): string {
  return state.workerId;
}

// ---------------------------------------------------------------------------
// Lifecycle listeners — jobs.ts subscribes to mirror the in-memory view the
// UI polls (isJobRunning / progress / lastError). Decouples queue execution
// from the registry without an import cycle.

export type JobClaimedListener = (jobId: string, kind: JobKind, entityId: string) => void;
export type JobFinishedListener = (
  jobId: string,
  kind: JobKind,
  entityId: string,
  status: "done" | "cancelled" | "failed" | "interrupted",
  errorMessage: string | null
) => void;

const listeners: { claimed: Set<JobClaimedListener>; finished: Set<JobFinishedListener> } = {
  claimed: new Set(),
  finished: new Set(),
};

export function onJobClaimed(cb: JobClaimedListener): void {
  listeners.claimed.add(cb);
}

export function onJobFinished(cb: JobFinishedListener): void {
  listeners.finished.add(cb);
}

function emitClaimed(jobId: string, kind: JobKind, entityId: string): void {
  for (const cb of listeners.claimed) {
    try { cb(jobId, kind, entityId); } catch (err) { log.error("claimed listener crashed", { err }); }
  }
}

function emitFinished(
  jobId: string,
  kind: JobKind,
  entityId: string,
  status: "done" | "cancelled" | "failed" | "interrupted",
  errorMessage: string | null
): void {
  for (const cb of listeners.finished) {
    try { cb(jobId, kind, entityId, status, errorMessage); } catch (err) { log.error("finished listener crashed", { err }); }
  }
}

// ---------------------------------------------------------------------------
// Handler registry — kinds whose work can be rebuilt from DB state. These
// survive process death: boot recovery re-enqueues them and the standalone
// worker (scripts/worker.mts) can execute them without the original closure.

export type JobHandler = (
  entityId: string,
  /** Parsed Job.payload — the enqueue-time request options (null when the
   *  enqueuing route had nothing request-scoped to preserve). */
  payload: unknown
) => Promise<void>;

const handlers = new Map<JobKind, JobHandler>();

export function registerJobHandler(kind: JobKind, handler: JobHandler): void {
  handlers.set(kind, handler);
}

export function handlerKinds(): JobKind[] {
  return [...handlers.keys()];
}

// ---------------------------------------------------------------------------
// Enqueue

export interface EnqueueResult {
  jobId: string;
}

/**
 * Create a pending Job row. The caller registers the closure right after
 * (registerClosure) and triggers a tick so latency stays ~0 in-process.
 */
export async function createPendingJob(input: {
  organizationId: string;
  userId: string | null;
  kind: JobKind;
  entityId: string;
  /** Request-scoped options for the crash-recovery handler (JSON-encoded). */
  payload?: unknown;
  /** S115 — the idempotency key: a retry of the same logical work resolves
   *  to the standing row WHATEVER its status (a done row is NOT re-enqueued
   *  — the retry-after-done double-bill path dies here). Null = legacy
   *  un-keyed enqueue (the pending/running dedup still guards those). */
  idempotencyKey?: string | null;
}): Promise<EnqueueResult & { duplicate: boolean }> {
  const maxAttempts = MAX_ATTEMPTS_BY_KIND[input.kind] ?? DEFAULT_MAX_ATTEMPTS;
  if (input.idempotencyKey) {
    // Insert-on-key: read first (the common case — a fresh key), let the
    // unique index catch the race, re-read on collision. Exactly one row
    // per key, ever. DONE (and pending/running) rows are duplicates — the
    // logical work already happened or is happening; the retry-after-done
    // double-bill path dies here. FAILED/cancelled/interrupted rows are
    // RE-QUEUED: an honest retry of failed work re-runs the same row
    // (attempts stay counted; maxAttempts still bounds the retries). An
    // exhausted key is terminal; a deliberate new generation needs a new key.
    const standing = await db.job.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (standing) {
      if (["pending", "running", "done"].includes(standing.status))
        return { jobId: standing.id, duplicate: true };
      if (standing.attempts >= standing.maxAttempts) return { jobId: standing.id, duplicate: true };
      // Re-queue the terminal row — CONDITIONALLY (the S100 fencing law: no
      // unconditional Job writes in this file). The status guard makes the
      // re-queue race-safe: only a row still in the failed family moves.
      const moved = await db.job.updateMany({
        where: {
          id: standing.id,
          leaseToken: standing.leaseToken,
          attempts: { lt: standing.maxAttempts },
          status: { in: ["failed", "cancelled", "interrupted"] },
        },
        data: {
          status: "pending",
          nextRunAt: new Date(),
          error: null,
          cancelRequested: false,
          progress: 0,
          label: null,
        },
      });
      return { jobId: standing.id, duplicate: moved.count !== 1 };
    }
    try {
      const row = await db.job.create({
        data: {
          organizationId: input.organizationId,
          userId: input.userId,
          kind: input.kind,
          entityId: input.entityId,
          status: "pending",
          maxAttempts,
          nextRunAt: new Date(),
          startedAt: new Date(),
          idempotencyKey: input.idempotencyKey,
          ...(input.payload === undefined || input.payload === null
            ? {}
            : { payload: JSON.stringify(input.payload) }),
        },
      });
      return { jobId: row.id, duplicate: false };
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") {
        const winner = await db.job.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
        if (winner) return { jobId: winner.id, duplicate: true };
      }
      throw err;
    }
  }
  const row = await db.job.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      kind: input.kind,
      entityId: input.entityId,
      status: "pending",
      maxAttempts,
      nextRunAt: new Date(),
      startedAt: new Date(),
      ...(input.payload === undefined || input.payload === null
        ? {}
        : { payload: JSON.stringify(input.payload) }),
    },
  });
  return { jobId: row.id, duplicate: false };
}

/** Register the in-process closure for a job this process created. */
export function registerClosure(jobId: string, fn: () => Promise<void>, ctx: TenantCtx | null): void {
  if (state.closures.size >= MAX_CLOSURES) {
    // Evict the oldest entry — its job either finished or belongs to a dead
    // request; the handler registry is the durable path either way.
    const oldest = state.closures.keys().next().value;
    if (oldest) state.closures.delete(oldest);
  }
  state.closures.set(jobId, { fn, ctx, registeredAt: Date.now() });
}

// ---------------------------------------------------------------------------
// Claim + execute

function backoffMs(attempts: number): number {
  const exp = BACKOFF_BASE_MS * Math.pow(2, Math.max(0, attempts - 1));
  return Math.min(exp, BACKOFF_CAP_MS) + Math.floor(Math.random() * 2_000);
}

// ---------------------------------------------------------------------------
// Claim + lease (S100 / P0.2)

export interface ClaimResult {
  claimed: boolean;
  /** The fencing token stamped by THIS claim (0 when not claimed). */
  leaseToken: number;
}

/**
 * The atomic claim primitive: flips a pending row to running and stamps a
 * fresh MONOTONIC fencing token + lease deadline. Exported for the lease
 * battery (test-queue phase C) — tickQueue is the only in-app caller.
 * Returns claimed=false when the row is ineligible, already claimed,
 * over capacity, or its transaction definitely lost a serialization race.
 */
const NOT_CLAIMED: ClaimResult = { claimed: false, leaseToken: 0 };

/** A serialization/write conflict yields no executable claim at this caller.
 * The next tick can observe fresh rows; never retry an ambiguous commit as
 * a new claim. If its commit was applied but the reply was lost, lease recovery
 * owns that row, not this invocation. */
function claimConflict(error: unknown, sqlite: boolean): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "P2034" || (sqlite && e.code === "P1008") || e.code === "SQLITE_BUSY" || e.code === "SQLITE_BUSY_SNAPSHOT" ||
    (typeof e.message === "string" && /SQLITE_BUSY(?:_SNAPSHOT)?|database is locked/i.test(e.message));
}

const claimSelect = {
  organizationId: true, kind: true, status: true, cancelRequested: true,
  nextRunAt: true, attempts: true, maxAttempts: true, leaseToken: true,
} as const;
type ClaimCandidate = Prisma.JobGetPayload<{ select: typeof claimSelect }>;

/** Atomic state transition using a precise snapshot guard. Heavy callers
 * also hold the org/write reservation while checking capacity; light jobs
 * have no count predicate, so a single independent CAS is sufficient. */
async function claimPendingSnapshot(
  client: Pick<Prisma.TransactionClient, "job">, jobId: string, workerId: string,
  row: ClaimCandidate, heavy: boolean,
): Promise<ClaimResult> {
  if (row.status !== "pending") return NOT_CLAIMED;
  const now = new Date();
  const where = { id: jobId, organizationId: row.organizationId, kind: row.kind,
    status: "pending", leaseToken: row.leaseToken, attempts: row.attempts, maxAttempts: row.maxAttempts };
  if (row.cancelRequested || row.attempts >= row.maxAttempts) {
    await client.job.updateMany({ where: { ...where, cancelRequested: row.cancelRequested },
      data: { status: row.cancelRequested ? "cancelled" : "failed", endedAt: now,
        error: row.cancelRequested ? "Cancelled before starting" : "Maximum queue attempts exhausted",
        claimedBy: null, claimedAt: null, leaseExpiresAt: null, leaseToken: { increment: 1 } } });
    return NOT_CLAIMED;
  }
  if (row.nextRunAt > now) return NOT_CLAIMED;
  if (heavy) {
    const running = await client.job.count({ where: { organizationId: row.organizationId, status: "running", kind: { in: [...HEAVY_KINDS] } } });
    if (running >= MAX_HEAVY_PER_ORG) return NOT_CLAIMED;
  }
  const claimed = await client.job.updateMany({ where: { ...where, cancelRequested: false, nextRunAt: { lte: now } },
    data: { status: "running", claimedBy: workerId, claimedAt: now, startedAt: now,
      endedAt: null, attempts: { increment: 1 }, leaseToken: { increment: 1 },
      leaseExpiresAt: new Date(now.getTime()+LEASE_TTL_MS) } });
  // The token is determined by the guarded prior value, avoiding a
  // separate read-back race even in the non-transactional light path.
  return claimed.count === 1 ? { claimed: true, leaseToken: row.leaseToken+1 } : NOT_CLAIMED;
}

export async function claimJob(jobId: string, workerId: string): Promise<ClaimResult> {
  failpointCheck("queue.claim");
  const sqlite = isLocalSqliteUrl(resolveDatabaseUrl());
  try {
    return await withCtxNull(async () => {
      const candidate = await rawDatabase.job.findUnique({ where: { id: jobId }, select: claimSelect });
      if (!candidate || candidate.status !== "pending") return NOT_CLAIMED;
      const heavy = (HEAVY_KINDS as readonly string[]).includes(candidate.kind);
      // Light claims never need a multi-statement transaction. Preserve
      // independent atomic-CAS semantics for request-scoped legacy writes
      // sharing a SQLite adapter while the queue tick is running.
      if (!heavy) return claimPendingSnapshot(rawDatabase, jobId, workerId, candidate, false);

      return rawDatabase.$transaction(async (tx) => {
        // better-sqlite3 opens a DEFERRED transaction. Reserve its existing
        // single-writer lock with a zero-row UPDATE before reading a
        // snapshot; this changes no rows or updatedAt timestamps.
        if (sqlite) await tx.$executeRaw`UPDATE "Job" SET "leaseToken" = "leaseToken" WHERE 1 = 0`;
        else {
          // Every heavy claimant takes the SAME organization's existing row
          // lock before count+CAS. PostgreSQL READ COMMITTED gives a fresh
          // snapshot after a waiting lock returns; other orgs do not share it.
          const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Organization" WHERE "id" = ${candidate.organizationId} FOR UPDATE`;
          if (locked.length !== 1) return NOT_CLAIMED;
        }
        const row = await tx.job.findUnique({ where: { id: jobId }, select: claimSelect });
        if (!row || row.status !== "pending" || row.organizationId !== candidate.organizationId ||
            row.kind !== candidate.kind || row.leaseToken !== candidate.leaseToken) return NOT_CLAIMED;
        return claimPendingSnapshot(tx, jobId, workerId, row, true);
      }, { isolationLevel: (sqlite ? "Serializable" : "ReadCommitted") as Prisma.TransactionIsolationLevel, maxWait: 10_000, timeout: 15_000 });
    });
  } catch (error) {
    if (claimConflict(error, sqlite)) return NOT_CLAIMED;
    throw error;
  }
}

/**
 * Extend the lease for the CURRENT token. False = lost: another claimant or
 * reap holds a newer token and this worker must stop writing. Throws on
 * transient DB errors — a failed renewal must not be confused with a lost
 * lease (the caller retries next interval; the lease still stands).
 */
export async function renewLease(jobId: string, leaseToken: number): Promise<boolean> {
  // Phase 8 fault-injection seam (see claimJob).
  failpointCheck("queue.lease.renew");
  const renewed = await withCtxNull(() =>
    rawDatabase.job.updateMany({
      where: { id: jobId, leaseToken, status: "running", leaseExpiresAt: { gt: new Date() } },
      data: { leaseExpiresAt: new Date(Date.now() + LEASE_TTL_MS) },
    })
  );
  return renewed.count === 1;
}

/**
 * Expired-lease recovery (S100 / P0.2) — the cross-process story the old
 * module header documented as its known limitation: any "running" row whose
 * lease expired AND whose kind this process can re-execute (a registered
 * handler — the durable resume path) is either terminalized if cancelled or
 * exhausted, or flipped back to pending within the standing attempt budget. Its
 * fencing token BUMPED, which instantly blinds the previous claimant's
 * writes. NULL-lease legacy rows never match (SQL NULL is not lt now) —
 * they keep the boot-recovery contract. Safe to run from every process;
 * scoped to handler kinds so non-resumable rows keep their honest
 * "interrupted" degradation instead of becoming unrunnable pending rows.
 */
export async function reapExpiredLeases(): Promise<number> {
  const kinds = handlerKinds();
  if (!kinds.length) return 0;
  const now = new Date();
  const count = await withCtxNull(async () => {
    const expired = { status: "running", leaseExpiresAt: { lt: now }, kind: { in: kinds } };
    const fence = { claimedBy: null, claimedAt: null, leaseExpiresAt: null, leaseToken: { increment: 1 } };
    const cancelled = await rawDatabase.job.updateMany({ where: { ...expired, cancelRequested: true },
      data: { ...fence, status: "cancelled", endedAt: now, error: "Cancelled while worker lease expired" } });
    const exhausted = await rawDatabase.job.updateMany({ where: { ...expired, cancelRequested: false, attempts: { gte: rawDatabase.job.fields.maxAttempts } },
      data: { ...fence, status: "failed", endedAt: now, error: "Worker lease expired — maximum queue attempts exhausted." } });
    const reaped = await rawDatabase.job.updateMany({ where: { ...expired, cancelRequested: false, attempts: { lt: rawDatabase.job.fields.maxAttempts } },
      data: { ...fence, status: "pending", endedAt: null, nextRunAt: now, error: "Lease expired — reclaimed for another attempt." } });
    return cancelled.count + exhausted.count + reaped.count;
  });
  if (count > 0) log.warn("reconciled expired job leases", { count });
  return count;
}

/**
 * The fencing write (S100 / P0.2): terminal job state lands ONLY when the
 * caller still holds the CURRENT lease token. Returns false when fenced —
 * a stale worker must treat its results as discarded and surface nothing
 * (the newer claimant owns the row and will report its own outcome).
 */
export async function writeOutcomeIfLeased(
  jobId: string,
  leaseToken: number,
  data: Prisma.JobUpdateManyMutationInput
): Promise<boolean> {
  const written = await withCtxNull(() =>
    rawDatabase.job.updateMany({ where: { id: jobId, leaseToken, status: "running", leaseExpiresAt: { gt: new Date() } }, data })
  );
  return written.count === 1;
}

/** S101 — tick counter gating the lazy expired-storage-hold sweep (~1/min). */
let storageSweepTick = 0;
let maintenanceTick = 0;
const maintenanceHandlers = new Set<() => Promise<void>>();
/** Register a bounded idempotent durable-outcome reconciler. No worker
 * specific behavior is coupled into this generic queue. */
export function registerQueueMaintenance(handler: () => Promise<void>): () => void {
  maintenanceHandlers.add(handler);
  return () => { maintenanceHandlers.delete(handler); };
}

/**
 * One claim pass. Claimable set depends on role:
 *   web    — jobs this process created (closure present) + handler kinds
 *   worker — handler kinds only (it cannot run foreign closures)
 */
export async function tickQueue(): Promise<void> {
  if (state.ticking || state.noClaim) return;
  state.ticking = true;
  try {
    // S100 — expired-lease recovery first: stale running rows return to
    // pending so the claim scan below can hand them to a live process.
    const reaped = await reapExpiredLeases().catch(() => 0);
    if (++maintenanceTick % 5 === 1 || reaped > 0) {
      for (const maintenance of maintenanceHandlers) {
        await maintenance().catch((err) => log.error("queue maintenance failed", { err }));
      }
    }

    // S101 — expired storage holds release quota lazily: an indexed scan
    // that is a no-op the overwhelming majority of ticks. One minute per
    // process keeps the amortized cost at zero; the dynamic import avoids
    // a load-time cycle (storage.ts sits below the queue in the graph).
    // S102 — the shared rate limiter's stale windows are swept in the same
    // lazy slot (kept 5 windows for forensics, deleted after).
    // Phase 9 — the per-tier render quota's day rows join the slot (kept 8
    // days for forensics; the (org, UTC-day) reset is structural, the sweep
    // is pure retention).
    if (++storageSweepTick % 60 === 0) {
      void import("./storage")
        .then((m) => m.sweepExpiredStorageReservations())
        .catch(() => {});
      void import("./shared-rate-limit")
        .then((m) => m.sweepRateLimitCounters())
        .catch(() => {});
      void import("./tier-limits")
        .then((m) => m.sweepTierRenderCounters())
        .catch(() => {});
    }

    const now = new Date();
    const closureIds = [...state.closures.keys()];
    const kinds = handlerKinds();

    // Build the claimable filter. A web process with no closures and no
    // registered handlers has nothing to claim.
    const claimable: { id?: { in: string[] }; kind?: { in: string[] } }[] = [];
    if (closureIds.length) claimable.push({ id: { in: closureIds } });
    if (kinds.length) claimable.push({ kind: { in: kinds } });
    if (!claimable.length) return;

    const candidates = await withCtxNull(() =>
      rawDatabase.job.findMany({
        where: {
          status: "pending",
          nextRunAt: { lte: now },
          OR: claimable,
        },
        orderBy: { nextRunAt: "asc" },
        take: CLAIM_BATCH * 3, // over-fetch: some fail caps/cancel checks
      })
    );

    for (const candidate of candidates) {
      if (state.active >= MAX_ACTIVE_PER_PROCESS) break;

      const kind = candidate.kind as JobKind;
      const hasClosure = state.closures.has(candidate.id);
      const hasHandler = handlers.has(kind);
      if (!hasClosure && !hasHandler) continue; // another process's closure job

      // Eligibility, cancellation, attempt ceiling and heavy capacity are
      // all authoritative inside claimJob's serialized transaction.
      const claim = await claimJob(candidate.id, state.workerId).catch(() => ({ claimed: false, leaseToken: 0 }));
      if (!claim.claimed) continue;

      // Detached execution — the tick keeps claiming; jobs run concurrently
      // (bounded by MAX_ACTIVE_PER_PROCESS, incremented below before detach
      // so the loop can't oversubscribe in the await window).
      state.active += 1;
      void executeClaimed(candidate.id, kind, candidate.entityId, candidate.organizationId, candidate.userId, candidate.payload ?? null, claim.leaseToken)
        .finally(() => {
          state.active -= 1;
        });
    }
  } catch (err) {
    log.error("queue tick failed", { err });
  } finally {
    state.ticking = false;
  }
}

/**
 * Execute one claimed job row: closure (if this process has it) or handler,
 * under the captured/restored tenant ctx and cancel key. Sets final status
 * with retry backoff on failure.
 */
async function executeClaimed(
  jobId: string,
  kind: JobKind,
  entityId: string,
  organizationId: string,
  userId: string | null,
  payloadRaw: string | null,
  /** The fencing token stamped by the claim that started this run (S100). */
  leaseToken: number
): Promise<void> {
  emitClaimed(jobId, kind, entityId);

  const closure = state.closures.get(jobId) ?? null;
  const handler = handlers.get(kind) ?? null;
  if (!closure && !handler) {
    // Claimed but unrunnable (closure evaporated, no handler) — interrupt
    // honestly instead of leaving a forever-running row. FENCED write
    // (S100): only if this run still holds the current lease token.
    const fenced = await withCtxNull(() =>
      rawDatabase.job.updateMany({
        where: { id: jobId, leaseToken, status: "running", leaseExpiresAt: { gt: new Date() } },
        data: {
          status: "interrupted",
          endedAt: new Date(),
          error: "Server restarted while this job was queued — run the stage again.",
        },
      })
    ).catch(() => ({ count: 0 }));
    if (fenced.count !== 1) {
      log.warn("stale executor fenced — interrupted outcome discarded", { jobId, kind, leaseToken });
      return;
    }
    emitFinished(jobId, kind, entityId, "interrupted", "Server restarted while this job was queued — run the stage again.");
    return;
  }

  const jobKey = `${entityId}:${kind}`;

  // Cross-process cancellation: poll the row's cancelRequested and mirror it
  // into the in-memory cancel set, where cancellableSleep/throwIfCancelled
  // already look. Also cleared on finish.
  const watcher = setInterval(() => {
    void withCtxNull(() => rawDatabase.job.findUnique({ where: { id: jobId }, select: { cancelRequested: true } }))
      .then((row) => {
        if (row?.cancelRequested) requestCancel(jobKey);
      })
      .catch(() => {});
  }, 2_000);
  state.cancelWatchers.set(jobId, watcher);

  // S100 — the lease renewer, every LEASE_RENEW_MS (TTL/3). A FAILED
  // renewal is authoritative (count 0 after a successful query): someone
  // else owns the row now — cancel the body at its next cancel point and
  // let the fenced terminal write discard this run. A THROWN (transient
  // DB) error keeps the lease — the next interval retries; a single missed
  // renew must not lose the lease (three chances before expiry).
  const renewer = setInterval(() => {
    void renewLease(jobId, leaseToken)
      .then((alive) => {
        if (!alive) {
          log.warn("job lease lost — a newer claimant owns this row; discarding results", {
            jobId,
            kind,
            leaseToken,
          });
          requestCancel(jobKey);
        }
      })
      .catch(() => {});
  }, LEASE_RENEW_MS);

  let outcome: "done" | "cancelled" | "retry" | "failed" = "done";
  let errorMessage: string | null = null;
  let jobError: unknown = null; // the RAW error — permanent-failure classification reads it

  try {
    if (closure) {
      // Re-enter the enqueue-time tenant ctx — the deferred call would
      // otherwise run outside any scope (ALS follows the CALLER's context).
      const body = () => runWithCancelKey(jobKey, closure.fn);
      const leased = () => jobLeaseStorage.run({ jobId, leaseToken }, body);
      if (closure.ctx) await withCtx(closure.ctx, leased);
      else await withCtxNull(leased);
    } else if (handler) {
      const ctx = await ctxFromRow(organizationId, userId);
      if (!ctx) throw new Error("Job row has no user to run as — cannot restore tenant context");
      // Parse the durable payload ONCE here — handlers receive plain data and
      // stay free of storage/serialization concerns. A corrupt payload (hand-
      // edited row, older writer) degrades to null instead of killing the job.
      let payload: unknown = null;
      if (payloadRaw) {
        try {
          payload = JSON.parse(payloadRaw);
        } catch {
          log.warn("job payload failed to parse — running with defaults", { jobId, kind });
        }
      }
      await withCtx(ctx, () =>
        jobLeaseStorage.run({ jobId, leaseToken }, () =>
          runWithCancelKey(jobKey, () => handler(entityId, payload))
        )
      );
    }
  } catch (err) {
    if (err instanceof JobCancelledError) {
      outcome = "cancelled";
      errorMessage = errorText(err, "Cancelled by the user");
    } else if (err instanceof LeaseLostError) {
      // A fenced side effect refused to land (lease lost mid-run). Treat it
      // as a retry, not a hard failure: if this worker was reclaimed, the
      // fenced terminal write discards the outcome entirely; if the lease
      // merely expired (transient DB outage), requeueing is the safe path.
      outcome = "retry";
      errorMessage = errorText(err, "Job lease lost mid-run — requeued");
    } else {
      jobError = err;
      errorMessage = errorText(err, `${kind} job failed`);
      outcome = "failed";
    }
  } finally {
    clearInterval(watcher);
    clearInterval(renewer);
    state.cancelWatchers.delete(jobId);
  }

  // Read attempts BEFORE deciding retries (claim already incremented).
  const row = await withCtxNull(() => rawDatabase.job.findUnique({ where: { id: jobId }, select: { attempts: true, maxAttempts: true } })).catch(() => null);
  const attempts = row?.attempts ?? 1;
  const maxAttempts = row?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  // Phase 7 — the never-retry law: a PERMANENT failure (dead credentials,
  // quota/policy refusal, tenant-ownership violation, invalid media) goes
  // straight to the dead-letter state on the FIRST attempt. Retrying it
  // cannot succeed and re-pays the call.
  if (outcome === "failed" && isPermanentFailure(jobError)) {
    log.warn("job failed PERMANENTLY — dead-lettered without retry", { jobId, kind, entityId, attempts, error: errorMessage });
  } else if (outcome === "failed" && attempts < maxAttempts) outcome = "retry";

  // The closure survives a RETRY so the creating process re-runs it with the
  // original request-scoped data; terminal outcomes release it.
  if (outcome !== "retry") state.closures.delete(jobId);

  const now = new Date();
  try {
    // S100 — the FENCED terminal write: the outcome lands ONLY if this run
    // still holds the current lease token. A stale worker (lease reaped or
    // re-claimed mid-run) affects ZERO rows — its results are discarded
    // and nothing is emitted, because the newer claimant owns the row and
    // will report its own outcome.
    const fenced = await writeOutcomeIfLeased(
      jobId,
      leaseToken,
      outcome === "done"
        ? { status: "done", endedAt: now, progress: 1, error: null }
        : outcome === "cancelled"
          ? { status: "cancelled", endedAt: now, error: errorMessage }
          : outcome === "retry"
            ? { status: "pending", endedAt: null, claimedBy: null, claimedAt: null, leaseExpiresAt: null, nextRunAt: new Date(Date.now() + backoffMs(attempts)), error: errorMessage }
            : { status: "failed", endedAt: now, error: errorMessage },
    );
    if (!fenced) {
      log.warn("stale executor fenced — outcome discarded", { jobId, kind, leaseToken, outcome });
      return;
    }
  } catch (err) {
    log.error("queue failed to persist job outcome", { jobId, kind, err });
  }

  if (outcome === "retry") {
    log.warn("job failed — requeued with backoff", { jobId, kind, entityId, attempts, nextInMs: backoffMs(attempts), error: errorMessage });
  } else {
    if (outcome === "failed") {
      // WARN, not error: a terminal job failure is a HANDLED state — the
      // outcome is persisted, the UI surfaces it, retries stay possible.
      // The queue's own defects (lost outcomes, persistence errors) are
      // the error-level lines above. A no-provider deployment fails every
      // job by design; the log contract rightly refuses designed
      // degradation at error level.
      log.warn("job failed permanently", { jobId, kind, entityId, attempts, error: errorMessage });
    }
    emitFinished(
      jobId,
      kind,
      entityId,
      outcome === "done" ? "done" : outcome,
      errorMessage
    );
  }
}

/** Restore a TenantCtx from a Job row (membership lookup gives the role). */
async function ctxFromRow(organizationId: string, userId: string | null): Promise<TenantCtx | null> {
  if (!userId) return null;
  const membership = await withCtxNull(() =>
    rawDatabase.membership.findFirst({ where: { userId, organizationId } })
  );
  if (!membership) return null;
  return { userId, organizationId, role: membership.role };
}

// ---------------------------------------------------------------------------
// Loop

export function startQueueLoop(): void {
  if (state.timer) return;
  state.timer = setInterval(() => {
    void tickQueue();
  }, QUEUE_TICK_MS);
  // Never hold the event loop open just for the queue (worker calls explicitly).
  state.timer.unref?.();
}

/** Enqueue + immediate tick — keeps request→execution latency near zero. */
export function kickQueue(): void {
  void tickQueue();
}

// ---------------------------------------------------------------------------
// Boot recovery integration

/**
 * A stale "running" row (from a dead process) becomes claimable again when
 * its kind has a handler — the durable resume path. Kinds without handlers
 * keep the interrupted + user-visible-error behavior.
 */
export async function reenqueueIfHandlerKind(jobId: string, kind: string, expectedLeaseToken?: number): Promise<boolean> {
  if (!handlers.has(kind as JobKind)) return false;
  // A stale boot snapshot is not permission to change a newer live claim.
  // A registered-kind race is handled here (true), never falls through to
  // an unconditional generic interruption at the caller.
  await withCtxNull(async () => {
    const row = await rawDatabase.job.findUnique({ where: { id: jobId }, select: {
      kind: true, status: true, leaseToken: true, claimedBy: true, cancelRequested: true,
      attempts: true, maxAttempts: true, leaseExpiresAt: true,
    } });
    if (!row || row.kind !== kind || row.status !== "running" ||
        (expectedLeaseToken !== undefined && row.leaseToken !== expectedLeaseToken) ||
        (!claimIsStale(row.claimedBy) && (!row.leaseExpiresAt || row.leaseExpiresAt > new Date()))) return;
    const terminal = row.cancelRequested ? "cancelled" : row.attempts >= row.maxAttempts ? "failed" : null;
    const now = new Date();
    await rawDatabase.job.updateMany({ where: { id: jobId, kind, status: "running",
      leaseToken: row.leaseToken, claimedBy: row.claimedBy, cancelRequested: row.cancelRequested,
      attempts: row.attempts, maxAttempts: row.maxAttempts, leaseExpiresAt: row.leaseExpiresAt },
      data: { status: terminal ?? "pending", claimedBy: null, claimedAt: null,
        leaseExpiresAt: null, leaseToken: { increment: 1 }, nextRunAt: now, endedAt: terminal ? now : null,
        error: terminal === "cancelled" ? "Cancelled while worker was unavailable" : terminal === "failed" ? "Maximum queue attempts exhausted" : "Worker interrupted — reclaimed for another attempt." } });
  });
  return true;
}

/** Queue diagnostics for GET /api/status. */
export function queueStats() {
  return {
    workerId: state.workerId,
    role: state.role,
    active: state.active,
    closures: state.closures.size,
    handlerKinds: handlerKinds(),
    noClaim: state.noClaim,
    caps: { perProcess: MAX_ACTIVE_PER_PROCESS, heavyPerOrg: MAX_HEAVY_PER_ORG },
    lease: { ttlMs: LEASE_TTL_MS, renewMs: LEASE_RENEW_MS }, // S100
  };
}

// ---------------------------------------------------------------------------
// Cross-process claim liveness
//
// claimedBy encodes "<role>:<pid>:<bootTs>". On a single host (the supported
// topology: one app process + optional worker, docker-compose shares the pid
// namespace only with --pid=host — separate containers do NOT share) a dead
// claimer's pid answers ESRCH. Multi-host HA needs the BullMQ driver —
// documented limitation, see the module header.

/** True when this row was claimed by THIS process. */
export function isOwnClaim(claimedBy: string | null): boolean {
  return claimedBy === state.workerId;
}

/**
 * True when the claimer's process is provably dead on this host. Unknown /
 * foreign-host claimers read as ALIVE (fail-safe: never kill a live job).
 * Same-host pid reuse can mask a dead claimer — accepted, rare, and the row
 * is still recovered on the next process boot.
 */
export function claimerPidIsDead(claimedBy: string | null): boolean {
  if (!claimedBy) return false;
  const parts = claimedBy.split(":");
  const pid = Number(parts[1]);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false; // alive (or a reused pid)
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ESRCH";
  }
}

/**
 * The full staleness predicate for boot recovery: may this process treat a
 * "running" row as abandoned? Called AFTER the startedAt < bootTs pre-check.
 *
 *   null claimedBy                      -> stale (Stage 1/2 legacy row — a
 *                                          Stage-3 claim always stamps it)
 *   my own workerId                     -> live (I am executing it)
 *   my role + my pid + earlier bootTs   -> stale (previous incarnation of
 *                                          THIS process reused the pid)
 *   anything else                       -> stale only when the pid is dead
 * Fail-safe by construction: an unknown/live claimer is never interrupted.
 */
export function claimIsStale(claimedBy: string | null): boolean {
  if (!claimedBy) return true;
  if (claimedBy === state.workerId) return false;
  const [role, pidStr, bootStr] = claimedBy.split(":");
  const myBoot = state.workerId.split(":")[2];
  if (role === state.role && Number(pidStr) === process.pid && bootStr !== myBoot) {
    return true; // previous incarnation of this very process
  }
  return claimerPidIsDead(claimedBy);
}


// ---------------------------------------------------------------------------
// Metrics (Phase 7) — safe, redacted queue observability for the operator
// health surface. Counts and ages only; no payloads, no topics, no users.

export interface QueueMetrics {
  pending: number;
  running: number;
  failed: number;
  cancelled: number;
  done: number;
  /** Age (ms) of the OLDEST pending job — the queue-age signal. */
  oldestPendingAgeMs: number | null;
  /** Pending jobs whose next attempt is a RETRY (attempts > 1). */
  retrying: number;
  /** Running jobs past their lease deadline (about to be reaped). */
  expiringLeases: number;
}

export async function queueMetrics(): Promise<QueueMetrics> {
  const now = new Date();
  const [pending, running, failed, cancelled, done, oldest, retrying, expiring] =
    await Promise.all([
      rawDatabase.job.count({ where: { status: "pending" } }),
      rawDatabase.job.count({ where: { status: "running" } }),
      rawDatabase.job.count({ where: { status: "failed" } }),
      rawDatabase.job.count({ where: { status: "cancelled" } }),
      rawDatabase.job.count({ where: { status: "done" } }),
      rawDatabase.job.findFirst({
        where: { status: "pending" },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      }),
      rawDatabase.job.count({ where: { status: "pending", attempts: { gt: 1 } } }),
      rawDatabase.job.count({ where: { status: "running", leaseExpiresAt: { lt: now } } }),
    ]);
  return {
    pending,
    running,
    failed,
    cancelled,
    done,
    oldestPendingAgeMs: oldest ? now.getTime() - oldest.createdAt.getTime() : null,
    retrying,
    expiringLeases: expiring,
  };
}
