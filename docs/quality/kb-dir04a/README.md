# KB-DIR04A — read-only Story sequence review

A small Story-only creator aid for a gap after the existing scene-level
direction, source-safe camera, and caption word-preservation gates.

The actual existing two-line caption helper admits a 77-character caption
in a one-second cue while keeping each line under 42 chars. The explicit
sequence review flags this density, short cue dwell and adjacent reuse
of identical *current catalog selection metadata* across scenes. Thresholds
(>20 normalized Unicode code points/s or <800ms) are conservative local
engineering review prompts, not a standards-conformance or semantic test.
Intentional visual reuse can be appropriate.

Coverage is disclosed, including unmeasured or invalid cue windows and
unavailable catalog decisions. Caption checks require the existing exact
measured plan receipt/clock, known timing-source marker and exact normalized
narration coverage; sentence-proportional estimates are labeled. Selection
checks require exact current decisions and current eligible catalog metadata,
not bytes or actual rendered media verification. No automatic choices,
creative score, source change, asset fetch, provider call, render, or job.

The authenticated no-store Story review route reuses the current revision/
catalog fingerprint, owner/admin/editor restriction and final freshness recheck.
The UI is explicit, expires results and invalidates on local draft/plan/
selection/busy/job changes. No new data model or generic Director engine.

Focused test: `node --import tsx scripts/test-kb-dir04a-sequence-review.mts`.
Actual direct authenticated route fixture (disposable migrated SQLite):
`scripts/test-kb-dir04a-authority.mts`, registered in the existing Studio
artifact battery. Native fictional metadata-only browser fixture:
`e2e/kb-dir04a-sequence-review.spec.ts`. No actual media or narration
quality is claimed. A separate owner-reviewed full Story production is still
needed before claiming perceptual improvements.
