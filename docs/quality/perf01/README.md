# PERF-01: durable Story render acceptance

Story renders are admitted atomically with their durable SQL Job and quota. The web request does not render inline; workers claim using the existing lane-wide per-organization heavy cap. Each claim has a bounded lease and attempt-specific object key. Only the active lease may publish progress, QC or output. Bound plan, narration, visuals, approvals and music rights are revalidated before publication; inputs changed during preparation require a new render. Two claims maximum per automatic generation; an explicit permitted retry creates a new generation. Old non-queue Story jobs must be drained before enabling the new release. Other lanes retain their existing execution path.

## Actual local recovery proof

Synthetic repository-owned imagery and Flite fixture, not a cinematic quality claim. An isolated web-only Studio editor admitted the Story render; five duplicate submissions returned 409. Independent worker process killed during scene-render; second worker recovered the same job, lease 1 → 3, two attempts. Stale write refused. Actual editor MP4 download: 11.20 s container, 1920×1080 H.264/AAC, 30 fps; 4 caption cues, exact script. Receipt pins export hashes. A controlled post-ready generic job fault was reconciled without rerender. No paid calls or production traffic.

Run isolated local fixtures through `npm run test:queue-reliability`; real PostgreSQL service CI also invokes both new queue batteries. The browser proof requires a loopback development server with `IBISMUH_STUDIO_ENQUEUE_ONLY=1`, explicitly pinned local browser and isolated SQLite/storage paths; see `scripts/perf01-story-worker-proof.mts`. Do not point it at real customer data. `scripts/perf00-story-load.mts --lean-status` switches progress polling to the scalar status route in the existing local benchmark. Load fixtures are synthetic, not a production capacity estimate.

Limitations: Story preparation/TTS still follows the existing path. The shared queue is not a separate service or broker. A storage object written by an interrupted attempt may remain quota-accounted until safe lifecycle cleanup. No production deploy/load was performed.
