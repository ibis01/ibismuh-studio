// PERF01B pure polling/merge law; no DB, provider or network requests.
import assert from "node:assert/strict";
import type { ProjectState } from "../src/lib/ibismuh/api-dto";
import { isStoryRenderPollingActive, isPermanentStudioPollFailure, mergeStudioRenderStatus, needsStudioFullRefresh, studioPollInterval, type StudioRenderStatus } from "../src/lib/ibismuh/studio-render-status";
const stamp = "2026-12-27T00:00:00.000Z";
const state = { project: { id: "fixture-a", lane: "story", updatedAt: stamp }, planRevision: { id: "rev-1" }, assets: [], job: {
  id: "job-1", state: "running", stage: "scene-render", progress: 0.1, label: "Rendering scenes", failureClass: null, failureDetail: null, retryCount: 0, cancelRequested: false, startedAt: stamp, endedAt: null, createdAt: stamp, stages: [], events: [], artifact: null,
} } as unknown as ProjectState;
const status: StudioRenderStatus = { projectId: "fixture-a", projectUpdatedAt: stamp, revisionId: "rev-1", job: {
  id: "job-1", state: "running", stage: "scene-render", progress: 0.5, label: "Rendering scene 5", failureClass: null, failureDetail: null, retryCount: 0, cancelRequested: false, startedAt: stamp, endedAt: null, createdAt: stamp, updatedAt: stamp,
} };
assert(state.job && status.job);
const baseJob = state.job;
const leanJob = status.job;
assert.equal(isStoryRenderPollingActive(state), true);
assert.equal(needsStudioFullRefresh(state, status), false);
const merged = mergeStudioRenderStatus(state, status);
assert.equal(merged?.job?.progress, 0.5);
assert.equal(merged?.job?.label, "Rendering scene 5");
assert.equal(merged?.assets, state.assets);
assert.equal(merged?.planRevision, state.planRevision);
assert.equal(merged?.job?.stages, state.job?.stages);
assert.equal(mergeStudioRenderStatus(merged, { ...status, job: { ...leanJob, progress: 0.1 } }), merged, "late poll cannot regress progress");
assert.equal(mergeStudioRenderStatus(state, { ...status, projectId: "neighbor" }), state, "foreign status cannot merge");
for (const changed of [
  { ...status, projectUpdatedAt: "2026-12-27T00:00:01.000Z" },
  { ...status, revisionId: "rev-2" },
  { ...status, job: null },
  { ...status, job: { ...leanJob, id: "job-2" } },
  { ...status, job: { ...leanJob, stage: "audio-mix" as const } },
  { ...status, job: { ...leanJob, state: "ready" as const } },
  { ...status, job: { ...leanJob, cancelRequested: true } },
  { ...status, job: { ...leanJob, retryCount: 1 } },
]) {
  assert.equal(needsStudioFullRefresh(state, changed), true);
  assert.equal(mergeStudioRenderStatus(state, changed), state, "canonical transition refresh, not speculative ready/stages");
}
for (const terminal of ["ready", "cancelled", "failed", "quality-failure", "needs-repair", "retryable-failure"] as const) {
  const full = { ...state, job: { ...baseJob, state: terminal } };
  assert.equal(isStoryRenderPollingActive(full), false, `idle ${terminal} stops polling`);
}
assert.equal(isPermanentStudioPollFailure({ status: 401 }), true);
assert.equal(isPermanentStudioPollFailure({ status: 404 }), true);
assert.equal(studioPollInterval({ status: 403 }, 1, 0.5), false);
assert.equal(studioPollInterval(null, 0, 0.5), 1200);
assert(Number(studioPollInterval({ status: 500 }, 3, 0.5)) > Number(studioPollInterval({ status: 500 }, 1, 0.5)));
assert.equal(studioPollInterval({ status: 429, retryAfterMs: 45_000 }, 1, 0), 45_000);
assert.equal(studioPollInterval({ status: 500 }, 999, 0.5), 30_000);
console.log("✓ lean progress merge, foreign/late rejection, canonical stage/lifecycle/revision refresh, terminal/idle stop and bounded jitter/backoff/Retry-After passed");
