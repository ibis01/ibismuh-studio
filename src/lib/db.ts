import type { PrismaClient } from '@prisma/client'
import { createPrisma } from '@/lib/ibismuh/prisma-factory.mjs'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// `query` logging emits every SQL statement (with bound parameters — emails,
// token hashes, video topics…) into the logs and bloats log volume. Keep it
// for development only; production logs errors and can opt back in with
// IBISMUH_STUDIO_LOG_QUERIES=1 when a narrowly-scoped diagnostic is actually
// needed (pair it with the deployment's redaction/retention policy).
const logQueries =
  process.env.NODE_ENV !== 'production' || process.env.IBISMUH_STUDIO_LOG_QUERIES === '1'

// Prisma 7 (P1012): the client takes a DRIVER ADAPTER, not a URL — the
// factory picks better-sqlite3 (busy timeout 10s) vs pg per DATABASE_URL
// protocol. The S136 busy_timeout URL param became the adapter's `timeout`
// option; the law is unchanged.

// S136 — the SQLite contention floor (the Stabilisation Gate's data-
// integrity findings): S135 gave the interactive transactions explicit 60s
// budgets, but the ENGINE-level default stayed a 5-second writer lock — a
// second writer after it still failed the whole write. `busy_timeout` makes
// the wait polite at the engine level (now the better-sqlite3 adapter's
// `timeout` option); WAL lets readers proceed
// during a writer's commit and is a PERSISTENT property of the database
// file, so a one-shot bootstrap PRAGMA upgrades every future connection.
// Postgres datasources run MVCC and need neither.
const isSqlite = process.env.DATABASE_URL?.startsWith('file:') ?? false

export const db =
  globalForPrisma.prisma ??
  createPrisma({
    log: logQueries ? ['query', 'error'] : ['error'],
  })

if (isSqlite && !globalForPrisma.prisma) {
  // Fire-and-forget: a transient writer conflict (SQLITE_BUSY) retries once
  // after 250ms; any other failure degrades honestly to the old delete mode.
  db
    .$queryRawUnsafe('PRAGMA journal_mode=WAL')
    .catch(() =>
      new Promise((r) => setTimeout(r, 250)).then(() =>
        db.$queryRawUnsafe('PRAGMA journal_mode=WAL').catch(() => {})
      )
    )

  // Boot guard (the 2026-11-29 "no such table: CreditLedger" incident): a
  // SQLite file with ZERO tables means the schema was never pushed to the
  // file the app actually opens — every query then fails at runtime with
  // "no such table", surfacing one module at a time (the billing sweep warns
  // every interval, the UI shows bare 500s). Say the real problem ONCE,
  // loudly, with the exact remediation. Never fatal: boot must degrade
  // honestly, not crash (the instrumentation fault-tolerance law).
  void db
    .$queryRaw<{ n: number }[]>`SELECT COUNT(*) as n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
    .then((rows) => {
      if ((rows[0]?.n ?? 0) > 0) return
      const message =
        '[ibismuh-studio] The SQLite database is EMPTY — no tables. The schema was never pushed to the file ' +
        'the app opens. FIX: stop the dev server, run `npm run db:push` (or re-run the local setup script), ' +
        'then start the app again. If DATABASE_URL was recently changed, delete the stray empty ' +
        'db/custom.db so the pushed schema and the runtime file cannot diverge again.'
      // eslint-disable-next-line no-console -- operator-facing boot failure
      console.error(`\n${message}\n`)
    })
    .catch(() => {})
}

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
