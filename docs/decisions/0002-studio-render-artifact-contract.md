# ADR 0002 — Studio-lane render artifact contract, real compositor, and QC eligibility

Date: 2026-11-29 · Status: Accepted (implemented this revision) · Supersedes nothing; complements ADR 0001.

## Context

Two parallel render paths exist in the repo (verified at cb1d0aa):

1. **The Video lane** (`src/lib/ibismuh/video-jobs.ts` → `render.ts` → `proc.ts`) is a real,
   artifact-backed pipeline: ffmpeg/Chromium/i2v composition, ffprobe-backed structural QC
   (`qc.ts`), quota-admitted storage writes (`storage.ts`), tenant-guarded delivery
   (`api/videos/[id]/mp4`). This lane stays the production path for `Video` rows. **No change.**
2. **The Studio lane** (`src/lib/ibismuh/pipeline.ts` over `StudioProject` + `RenderJob` rows)
   compiles plans, runs a real structural QC engine (`qc-engine.ts`), and enforces a guarded
   state machine (`job-status.ts`) — but its three media stages (`scene-render`, `audio-mix`,
   `final-compose`) were `sleep()` placeholders that produced **no media artifact**, then
   transitioned `running → validating → ready` with `validating` as a zero-work label. A
   "ready" from this lane was not a media deliverable, and the start/resume QC gates were
   recency-only (no plan-fingerprint match) and resume had **no** gate at all.

## Decision

### D1 — Renderer (real, reuses established boundaries)

The studio lane's media stages now perform real work through the **existing** `runProcess`
ffmpeg/ffprobe wrapper (`proc.ts`) — the same machinery the video lane uses. No new renderer
dependency, no second rendering engine (the house law):

- **scene-render**: per-scene ffmpeg segment encode into a per-attempt temp dir
  (`storage.scratchDir`), with the cancellation checkpoint checked before each scene.
  Visual source per scene: the scene's generated image (`AssetRecord` `img-<sceneId>`,
  resolved via `safeAssetPath` with traversal refusal) when present; otherwise the lane's
  **declared gradient-board fallback** (`LaneScene.mode` / plan fallback — already declared
  per scene by the planner) rendered as a solid color board. Camera: Ken-Burns `zoompan`
  when the scene declares a `CameraPose`. Output segment: raw h264 `.mp4` segments.
- **audio-mix**: narration WAV (the measured receipt's `narrationAssetId` asset) is real
  audio; mixed to 48 kHz stereo AAC per the measured duration. No narration → the segments
  keep silent audio (`anullsrc`), declared in the artifact metadata as `audioCodec: "none"`.
- **final-compose**: ffmpeg concat of the scene segments + mux of the mixed narration +
  `-movflags +faststart`, deterministic settings (`-preset veryfast`, CRF 23, yuv420p),
  dimensions/fps from the plan envelope.
- **Supported output scope** (this ADR's honesty boundary): still-board + camera-pose +
  narration composition at plan dimensions. Whiteboard draw-along, graphics2d component
  animation, character rig motion and slides kinetics remain the **video lane engines'**
  capabilities; the studio lane does not silently claim them — its planner already declares
  fallbacks per scene, and the artifact metadata records the renderer identity so an
  operator can tell which composition produced a given file.

### D2 — Artifact contract (versioned, validated, then ready)

`ready` now means: a real MP4 was produced, ffprobe-validated, checksummed, durably stored,
and the metadata persisted transactionally. New nullable columns on `RenderJob` (forward-
compatible; `db push` only, no data migration):

`outputKey, outputBytes, outputSha256, outputContainer, outputVideoCodec, outputAudioCodec,
outputWidth, outputHeight, outputFps, outputDurationMs, validatedAt, validationJson,
rendererVersion` (+ `outputAttempt` temp-path tracking is NOT persisted — temp state dies
with the attempt).

`validating` is now real: ffprobe container/codec/dimensions/duration/stream checks (the
`qc.ts ffprobeJson` vocabulary) + nonzero size + sha256 (`crypto`) → `storage.putFromPath`
under `studio/<projectId>/<jobId>/final.mp4` (private by default, quota-admitted) → one
transactional write persisting artifact metadata **and** the `validating → ready` transition.
Validation failure → `retryable-failure`/`failed` via the existing policy table (class
`storage` or `invalid-input`); the temp dir is removed in every terminal path (success,
failure, cancel). Retries allocate a fresh attempt (`idempotencyKey` counter — existing law)
and never overwrite a prior ready artifact (the old object stays until a new ready replaces
the project's live pointer).

### D3 — Simulation is structural-only, never ready

There is no "simulation mode" switch and none is added. If ffmpeg is unavailable the
pipeline **fails closed** (the run ends `failed`/`retryable-failure` with the renderer error
as `failureDetail`) — it can never set `ready`. Storyboard/plan previews remain preview
labeled (unchanged). Preview-only compositions never persist an artifact or a ready state.

### D4 — One shared QC eligibility gate (start = resume = retry entry points)

`assertRenderEligibility(project, plan, { requireFreshForNeedsRepair })` — one server-side
function in `src/lib/ibismuh/render-eligibility.ts`, consumed by `startRender` **and**
`resumeRender`, evaluated inside the same interactive transaction that allocates the job row
(TOCTOU close-out). Law:

- A `needs-repair` last job requires a QC report that is (a) newer than the job's failure,
  (b) `overall !== "fail"`, and (c) **`planFingerprint === plan.fingerprint`** — the report
  must certify the exact immutable plan being queued. A stale-but-passing report (older run,
  or stamped for a different fingerprint) satisfies nothing.
- `retryRender` remains reachable only from `retryable-failure` (QC failures can never be
  blind-retried — existing law, unchanged).
- Stale-QC surfacing: the eligibility failure message names the mismatch (fingerprint
  prefix + report age) so the QC UI/operator knows exactly which report to refresh.

### D5 — Delivery (private by default, tenant-gated)

`GET /api/projects/[id]/artifact` streams the live ready artifact: `requireUser` + ALS
`auth.enter()`, org-scoped lookups through the tenant `$extends` client (cross-tenant id →
404), `Content-Type: video/mp4`, `Content-Disposition` inline (or attachment with
`?download=1`), storage-driver-aware (local stream or 300 s presigned redirect — same
posture as the video-lane mp4 route). No long-lived public URLs.

### D6 — Retention

No automatic garbage collection of artifacts exists or is added. Artifact objects live
under the project's storage namespace and are deleted only by project deletion (existing
cascade of owner-initiated deletes). A TTL retention policy is **not** defined in this ADR
(recorded as an explicit non-goal until a product decision exists).

## Consequences

- The studio lane's `ready` is now backed by a playable, checksummed, tenant-gated artifact.
- Render duration is real work now (seconds, not sleep) — bounded by scene count; the
  per-process/per-org concurrency caps in `queue.ts` still do not apply to the studio lane
  (it runs in-process, one active job per project enforced by `ACTIVE_JOB_STATES`), recorded
  as a known limitation.
- Operators can distinguish artifacts by `rendererVersion` (`ibismuh-studio-renderer-v1`).
- QC freshness is fingerprint-checked at the server boundary for every entry point.
