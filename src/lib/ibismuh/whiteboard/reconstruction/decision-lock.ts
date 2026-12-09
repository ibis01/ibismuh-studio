// WB-RECON review hardening — THE DECISION LOCK (the candidate's approve /
// reject single-shot law under CONCURRENCY).
//
// The decision route's receipt check ("already approved → 409") is a
// check-then-write: two simultaneous decisions can both observe
// `normalized` before either writes. The lock serializes a candidate's
// decision handlers WITHIN a web process, so the second request re-reads
// the receipt AFTER the first decision landed and loses with the readable
// 409 — no duplicate library row, no duplicate draw map, no duplicate
// activity row. Across processes the receipt itself stays the durable
// authority (the documented index law: decisions are single-shot; the
// receipt carries the audit either way).
//
// The map holds one resolved promise per touched candidate after its chain
// drains — decisions are terminal and the keys are candidate ids, so the
// footprint is bounded by the candidates a process has actually seen.

const locks = new Map<string, Promise<unknown>>();

/** Run `fn` as the exclusive decision holder for `key`. Callers queue
 *  behind the current holder; every queued caller still RUNS (its own
 *  receipt re-read decides 200/201/409) — the lock orders the work, it
 *  never skips it. The prior holder's failure never blocks the next
 *  decision. */
export function withDecisionLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(
    key,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}
