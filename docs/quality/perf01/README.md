# PERF-01: durable Story render acceptance

Story renders are admitted atomically with their durable SQL Job and quota. The web request does not render inline; workers claim using the existing lane-wide per-organization heavy cap. Each claim has a bounded lease and attempt-specific object key. Only the active lease may publish progress, QC or output. Bound plan, narration, visuals, approvals and music rights are revalidated before publication; inputs changed during preparation require a new render. Two claims maximum per automatic generation; an explicit permitted retry creates a new generation. Old non-queue Story jobs must be drained before enabling the new release. Other lanes retain their existing execution path.

## Actual local recovery proof

Synthetic repository-owned imagery and Flite fixture, not a cinematic quality claim. An isolated web-only Studio editor admitted the Story render; five duplicate submissions returned 409. Independent worker process killed during scene-render; second worker recovered the same job, lease 1 → 3, two attempts. Stale write refused. Actual editor MP4 download: 11.20 s container, 1920×1080 H.264/AAC, 30 fps; 4 caption cues, exact script. Receipt pins export hashes. A controlled post-ready generic job fault was reconciled without rerender. No paid calls or production traffic.

Run isolated local fixtures through `npm run test:queue-reliability`; real PostgreSQL service CI also invokes both new queue batteries. The browser proof requires a loopback development server with `IBISMUH_STUDIO_ENQUEUE_ONLY=1`, explicitly pinned local browser and isolated SQLite/storage paths; see `scripts/perf01-story-worker-proof.mts`. Do not point it at real customer data. `scripts/perf00-story-load.mts --lean-status` switches progress polling to the scalar status route in the existing local benchmark. Load fixtures are synthetic, not a production capacity estimate.

Limitations: Story preparation/TTS still follows the existing path. The shared queue is not a separate service or broker. A storage object written by an interrupted attempt may remain quota-accounted until safe lifecycle cleanup. No production deploy/load was performed.

## Matched local load evidence

Same route mix, sequential dev SQLite run, 15 seconds at each level with real 60s limiter windows retained. 20 fictional organizations/users, 50 projects and 100 media metadata rows per organization. 677 full / 684 lean total observations, zero unexpected errors, 429s, tenant leaks, paid calls or real accepted renders. Poll payload from 27,479 to 454 bytes (98.35% smaller).

| VU | Full p95 ms | Lean p95 ms | Full server-wide logged queries | Lean logged queries |
|---:|---:|---:|---:|---:|
| 1 | 187.57 | 128.03 | 185 | 124 |
| 5 | 614.76 | 322.12 | 828 | 509 |
| 10 | 800.93 | 274.87 | 1532 | 942 |
| 20 | 592.20 | 823.92 | 3137 | 1815 |

The high-load p95 did not improve. Logged DB query totals dropped 33–42%, but the 20-VU reference latency remains unmet; short sequential development-server measurements cannot establish production capacity or causality. The machine had nine visible Xeon Platinum 8370C logical CPUs and ~9.7 GiB total RAM. The two exact measured JSON receipts are committed alongside this document.
