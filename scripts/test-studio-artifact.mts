// test-studio-artifact.mts — ADR 0002 acceptance battery (the P0 remediation).
//
// Pins, with a real SQLite DB and REAL ffmpeg, that the studio render lane
// is artifact-backed end to end and that the QC gate is one shared law:
//
//   A. QC GATE MATRIX (pure)   — evaluateQcGate: no-QC / stale-report /
//                               failed-report / wrong-fingerprint / matching.
//   B. REAL RENDER             — authenticated project → startRender → real
//                               ffmpeg composition → ffprobe-validated,
//                               checksummed, durably stored artifact → ready,
//                               with scratch cleanup and honest metadata.
//   C. FAILURE HONESTY         — a drifted asset fails the render
//                               (provider-stale-asset → retryable-failure);
//                               no artifact, no ready; repair + resume
//                               produces the artifact.
//   D. SHARED GATE E2E         — startRender AND resumeRender both refuse a
//                               needs-repair project without fresh
//                               fingerprint-matched QC (412), and both admit
//                               with one.
//   E. CANCELLATION            — cancel mid-render → cancelled, no artifact,
//                               scratch cleaned.
//
// Run: npm run test:studio-artifact   (part of check; needs ffmpeg + SQLite)

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const _root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(_root);

const rawDb = (await import("../src/lib/ibismuh/prisma-factory.mjs")).createPrisma();

import {
  cancelActiveRender,
  resumeRender,
  startRender,
} from "../src/lib/ibismuh/pipeline";
import { evaluateQcGate } from "../src/lib/ibismuh/render-eligibility";
import { compilePlanEnvelope, serializePlanEnvelope, type AssetManifestEntry, type VideoPlanEnvelope } from "../src/lib/ibismuh/plan-envelope";
import { compileTimeline } from "../src/lib/ibismuh/timeline-ops";
import { resolveLane } from "../src/lib/ibismuh/studio-lanes";
import { ASPECT_GEOMETRY } from "../src/lib/ibismuh/studio-catalogs";
import { canonicalStringify, sha256HexBytes } from "../src/lib/ibismuh/canonical";
import { HttpError, safeAssetPath } from "../src/lib/ibismuh/dto-mappers";
import { materialize, stat as storageStat } from "../src/lib/ibismuh/storage";
import { withCtx } from "../src/lib/ibismuh/tenant";
import { ffprobeJson } from "../src/lib/ibismuh/qc";
import type { AudioReceipt } from "../src/lib/ibismuh/audio-receipt";
import { RENDERER_VERSION, type LaneScene, type PlannerOutput } from "../src/lib/ibismuh/planner-types";
import type { StudioProject } from "@prisma/client";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

/** Sequential plan: suites and tests run strictly in declaration order —
 *  later tests depend on earlier fixtures (the C.2 repair reuses C.1). */
type PlanEntry = { kind: "suite"; name: string } | { kind: "test"; name: string; fn: () => void | Promise<void> };
const PLAN: PlanEntry[] = [];

function suiteStart(name: string) {
  PLAN.push({ kind: "suite", name });
}

function test(name: string, fn: () => void | Promise<void>) {
  PLAN.push({ kind: "test", name, fn });
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

/** Poll until fn() returns truthy, or throw after timeoutMs. */
async function waitFor<T>(fn: () => Promise<T | null | undefined>, timeoutMs: number, label: string, intervalMs = 500): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > deadline) throw new Error(`timeout waiting for ${label} (${Math.round(timeoutMs / 1000)}s)`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

// --- fixtures ---------------------------------------------------------------

const MARK = `sadr_${Date.now().toString(36)}`;
const CLEANUP_PROJECT_IDS: string[] = [];
const CLEANUP_ORG_IDS: string[] = [];

const FIXTURE_USER = "sadr-fixture-user";

async function makeOrg(): Promise<string> {
  const org = await rawDb.organization.create({
    data: { name: `SADR fixture ${MARK} ${CLEANUP_ORG_IDS.length}`, slug: `sadr-${MARK}-${CLEANUP_ORG_IDS.length}` },
  });
  CLEANUP_ORG_IDS.push(org.id);
  return org.id;
}

async function runFfmpeg(args: string[]): Promise<void> {
  await execFileAsync("ffmpeg", ["-y", ...args], { timeout: 60_000 });
}

/** A real 320x180 PNG on disk + its sha256 (the asset's contentHash). */
async function makeImageAsset(projectId: string, assetId: string, color: string): Promise<{ storageKey: string; contentHash: string; bytes: number }> {
  const storageKey = `${projectId}/${assetId}.png`;
  const filePath = safeAssetPath(storageKey);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await runFfmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=320x180:d=1`, "-frames:v", "1", filePath]);
  const bytes = fs.readFileSync(filePath);
  return { storageKey, contentHash: sha256HexBytes(bytes), bytes: bytes.length };
}

/** A real 48 kHz stereo sine WAV + its sha256 (the narration receipt source). */
async function makeNarrationWav(projectId: string, durationSec: number): Promise<{ storageKey: string; contentHash: string; bytes: number }> {
  const storageKey = `${projectId}/narration.wav`;
  const filePath = safeAssetPath(storageKey);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  await runFfmpeg(["-f", "lavfi", "-i", `sine=frequency=440:duration=${durationSec}`, "-ar", "48000", "-ac", "2", filePath]);
  const bytes = fs.readFileSync(filePath);
  return { storageKey, contentHash: sha256HexBytes(bytes), bytes: bytes.length };
}

interface FixtureSceneSpec {
  id: string;
  withCamera: boolean;
  estimatedDurationMs: number;
}

interface FixtureProject {
  orgId: string;
  project: StudioProject;
  plan: VideoPlanEnvelope;
}

/**
 * A complete, QC-clean classic-lane project: real plan envelope, real lane
 * doc, real asset files (the asset-generate gate requires one per scene),
 * and — optionally — real narration + a measured receipt.
 */
async function makeRenderableProject(opts: {
  label: string;
  scenes: FixtureSceneSpec[];
  narrationSec: number;
  withReceipt: boolean;
}): Promise<FixtureProject> {
  const orgId = await makeOrg();
  const lane = resolveLane("classic");
  const geo = ASPECT_GEOMETRY["16:9"];

  const project = await rawDb.studioProject.create({
    data: {
      organizationId: orgId,
      title: `SADR ${opts.label} ${MARK}`,
      lane: "classic",
      format: lane.format,
      renderMode: lane.renderMode,
      status: "planned",
      briefJson: canonicalStringify({ topic: "fixture", niche: "history" }),
      briefHash: sha256HexBytes(Buffer.from(`sadr-brief-${MARK}-${opts.label}`)),
      aspect: "16:9",
      fps: lane.supportedFps.includes(30) ? 30 : lane.supportedFps[0],
      voice: "tongtong",
      tone: "informative",
    },
  });
  CLEANUP_PROJECT_IDS.push(project.id);

  // Real asset files + rows — one per scene (the asset-generate gate's law).
  const manifestEntries: AssetManifestEntry[] = [];
  for (const s of opts.scenes) {
    const assetId = `img-${s.id}`;
    const made = await makeImageAsset(project.id, assetId, s.withCamera ? "steelblue" : "seagreen");
    await rawDb.assetRecord.create({
      data: {
        projectId: project.id,
        organizationId: orgId,
        assetId,
        kind: "image",
        sourceKind: "generated",
        provider: "test-fixture",
        storageKey: made.storageKey,
        contentHash: made.contentHash,
        width: 320,
        height: 180,
        license: "Test fixture — creator owned",
        sceneRef: s.id,
        bytes: made.bytes,
      },
    });
    manifestEntries.push({
      assetId,
      sourceKind: "generated",
      license: "Test fixture — creator owned",
      contentHash: made.contentHash,
      width: 320,
      height: 180,
      storageKey: made.storageKey,
      tenantId: orgId,
    });
  }

  // Measured narration + receipt (optional).
  let receipt: AudioReceipt | null = null;
  let narrationAssetId: string | null = null;
  if (opts.withReceipt) {
    const made = await makeNarrationWav(project.id, opts.narrationSec);
    const audioRow = await rawDb.assetRecord.create({
      data: {
        projectId: project.id,
        organizationId: orgId,
        assetId: "narration-wav",
        kind: "audio",
        sourceKind: "generated",
        provider: "test-fixture",
        storageKey: made.storageKey,
        contentHash: made.contentHash,
        durationMs: Math.round(opts.narrationSec * 1000),
        license: "Test fixture — creator owned",
        bytes: made.bytes,
      },
    });
    narrationAssetId = audioRow.id;
    receipt = {
      version: 1,
      sourceHash: made.contentHash,
      durationMs: Math.round(opts.narrationSec * 1000),
      sampleRate: 48000,
      channels: 2,
      silenceSpans: [],
      sentenceSpans: [],
      normalization: { applied: false },
      provider: "test-fixture",
    };
    await rawDb.audioReceiptRecord.create({
      data: {
        projectId: project.id,
        organizationId: orgId,
        sourceHash: made.contentHash,
        durationMs: Math.round(opts.narrationSec * 1000),
        sampleRate: 48000,
        channels: 2,
        receiptJson: canonicalStringify(receipt),
        narrationAssetId,
      },
    });
  }

  // The plan envelope + lane doc.
  const scenes: LaneScene[] = opts.scenes.map((s, i) => ({
    id: s.id,
    index: i,
    narration: `Fixture narration for scene ${i}.`,
    visualIntent: `fixture visual ${i}`,
    caption: `CAP ${i}`,
    estimatedDurationMs: s.estimatedDurationMs,
    ...(s.withCamera
      ? { camera: { start: { x: 0, y: 0, w: 1, h: 1 }, end: { x: 0.06, y: 0.06, w: 0.9, h: 0.9 }, easing: "smooth" as const } }
      : {}),
  }));
  const laneDoc: PlannerOutput = {
    lane: "classic",
    scenes,
    fallback: { mode: "storyboard-fallback", reason: "test fixture declares the board fallback" },
    plannerMeta: { planner: "test-fixture", llmPass: "skipped" },
  };

  // Beat windows: measured narration when present, else the composed total
  // (scene count × declared duration) — every window ≥ 900ms (the QC law).
  const totalMs = opts.withReceipt
    ? Math.round(opts.narrationSec * 1000)
    : opts.scenes.length * opts.scenes[0].estimatedDurationMs;
  const beatCount = opts.scenes.length;
  const windowMs = Math.floor(totalMs / beatCount);
  ok(windowMs >= 900, `fixture beat window ${windowMs}ms must be ≥ 900ms — grow the narration`);

  const plan = compilePlanEnvelope({
    planId: `plan-${project.id}`,
    revision: 1,
    videoType: "classic",
    briefHash: project.briefHash,
    aspect: "16:9",
    width: geo.width,
    height: geo.height,
    fps: project.fps,
    narration: receipt
      ? { source: "sentence-timestamps", voiceId: "tongtong" }
      : { source: "estimate", estimatedDurationMs: totalMs, voiceId: "tongtong" },
    ...(receipt ? { audioReceipt: receipt } : {}),
    beats: opts.scenes.map((s, i) => ({
      id: `b${i + 1}`,
      narrationWindow: { startMs: i * windowMs, endMs: (i + 1) * windowMs },
      visualIntent: `fixture visual ${i}`,
      sceneRef: s.id,
    })),
    assets: manifestEntries,
    timeline: compileTimeline(`plan-${project.id}`, []),
    fallback: { mode: "storyboard-fallback", declared: true, reason: "test fixture declares the board fallback" },
    rendererVersion: RENDERER_VERSION,
  });

  const revRow = await rawDb.planRevision.create({
    data: {
      projectId: project.id,
      organizationId: orgId,
      revision: 1,
      status: "approved",
      lane: "classic",
      fingerprint: plan.fingerprint,
      briefHash: project.briefHash,
      planJson: serializePlanEnvelope(plan),
      laneDocJson: canonicalStringify(laneDoc),
    },
  });
  await rawDb.studioProject.update({ where: { id: project.id }, data: { currentPlanRevisionId: revRow.id } });

  const reloaded = await rawDb.studioProject.findUnique({ where: { id: project.id } });
  if (!reloaded) throw new Error("fixture project vanished after the plan revision was attached");
  return { orgId, project: reloaded, plan };
}

function sceneSpecs(n: number, durationMs: number): FixtureSceneSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `s${i + 1}`,
    withCamera: i % 2 === 0, // alternate Ken-Burns / still
    estimatedDurationMs: durationMs,
  }));
}

async function settleJob(jobId: string, label: string) {
  return waitFor(async () => {
    const row = await rawDb.renderJob.findUnique({ where: { id: jobId } });
    if (row && ["ready", "failed", "needs-repair", "retryable-failure", "cancelled"].includes(row.state)) return row;
    return null;
  }, 120_000, label);
}

// --- A. the QC gate matrix (pure) -------------------------------------------

suiteStart("A. evaluateQcGate — the one shared law (pure)");

const GATE_PLAN_FP = "a".repeat(64);
const baseJob = { state: "needs-repair", endedAt: new Date("2026-11-29T00:00:00Z"), createdAt: new Date("2026-11-29T00:00:00Z") };

test("A.1 no QC report at all → qc-fresh-required", () => {
  const d = evaluateQcGate({ lastJob: baseJob, qc: null, planFingerprint: GATE_PLAN_FP });
  eq(d.eligible, false, "eligible");
  eq(d.code, "qc-fresh-required", "code");
});

test("A.2 QC report OLDER than the failure → qc-fresh-required (stale recency)", () => {
  const d = evaluateQcGate({
    lastJob: baseJob,
    qc: { ranAt: new Date("2026-11-28T23:00:00Z"), overall: "pass", planFingerprint: GATE_PLAN_FP },
    planFingerprint: GATE_PLAN_FP,
  });
  eq(d.eligible, false, "eligible");
  eq(d.code, "qc-fresh-required", "code");
});

test("A.3 QC report FAILED → qc-fresh-required", () => {
  const d = evaluateQcGate({
    lastJob: baseJob,
    qc: { ranAt: new Date("2026-11-29T01:00:00Z"), overall: "fail", planFingerprint: GATE_PLAN_FP },
    planFingerprint: GATE_PLAN_FP,
  });
  eq(d.eligible, false, "eligible");
  eq(d.code, "qc-fresh-required", "code");
});

test("A.4 QC fresh + passing but for a DIFFERENT plan fingerprint → qc-stale-fingerprint", () => {
  const d = evaluateQcGate({
    lastJob: baseJob,
    qc: { ranAt: new Date("2026-11-29T01:00:00Z"), overall: "pass", planFingerprint: "b".repeat(64) },
    planFingerprint: GATE_PLAN_FP,
  });
  eq(d.eligible, false, "eligible");
  eq(d.code, "qc-stale-fingerprint", "code");
  ok(d.message.includes(GATE_PLAN_FP.slice(0, 12)), "the message names the queued fingerprint");
});

test("A.5 QC fresh + passing + fingerprint-matched → eligible", () => {
  const d = evaluateQcGate({
    lastJob: baseJob,
    qc: { ranAt: new Date("2026-11-29T01:00:00Z"), overall: "pass", planFingerprint: GATE_PLAN_FP },
    planFingerprint: GATE_PLAN_FP,
  });
  eq(d.eligible, true, "eligible");
  eq(d.code, "ok", "code");
});

test("A.6 non-needs-repair last job → always eligible (the gate guards needs-repair only)", () => {
  for (const state of ["cancelled", "failed", "retryable-failure", "ready"]) {
    const d = evaluateQcGate({ lastJob: { ...baseJob, state }, qc: null, planFingerprint: GATE_PLAN_FP });
    eq(d.eligible, true, `eligible for ${state}`);
  }
});

// --- B. the real render -------------------------------------------------------

suiteStart("B. real render → validated, checksummed, durably-stored artifact");

test("B.1 startRender composes a real MP4 with ffmpeg, validates it, stores it, then lands ready", async () => {
  const fx = await makeRenderableProject({
    label: "render",
    scenes: sceneSpecs(2, 1200),
    narrationSec: 2.4,
    withReceipt: true,
  });

  const jobDto = await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => startRender(fx.project.id));
  eq(jobDto.state, "queued", "startRender queues the job");

  const settled = await settleJob(jobDto.id, "the render job to settle");
  eq(settled.state, "ready", `job state (failureDetail: ${settled.failureDetail ?? "none"})`);

  // The artifact contract — every ADR 0002 field present and honest.
  ok(settled.outputKey, "outputKey persisted");
  eq(settled.outputKey, `studio/${fx.project.id}/${settled.id}/final.mp4`, "outputKey layout");
  ok((settled.outputBytes ?? 0) > 0, "outputBytes > 0");
  ok(/^[0-9a-f]{64}$/.test(settled.outputSha256 ?? ""), "outputSha256 is sha256 hex");
  eq(settled.outputContainer, "mp4", "container");
  eq(settled.outputVideoCodec, "h264", "video codec");
  eq(settled.outputAudioCodec, "aac", "audio codec");
  const geo = ASPECT_GEOMETRY["16:9"];
  eq(settled.outputWidth, geo.width, "width matches the plan geometry");
  eq(settled.outputHeight, geo.height, "height matches the plan geometry");
  ok(settled.validatedAt != null, "validatedAt persisted");
  eq(settled.rendererVersion, RENDERER_VERSION, "rendererVersion stamped");

  const validation = JSON.parse(settled.validationJson ?? "{}") as { passed?: boolean; checks?: Array<{ id: string; pass: boolean }> };
  eq(validation.passed, true, "validation passed");
  const ids = (validation.checks ?? []).map((c) => c.id).sort();
  ok(
    ids.includes("container") && ids.includes("video-stream") && ids.includes("audio-stream") && ids.includes("dimensions") && ids.includes("duration") && ids.includes("size"),
    "validation covers container/streams/dimensions/duration/size",
  );
  ok((validation.checks ?? []).every((c) => c.pass), "every validation check passed");

  // The bytes are REALLY there and match the recorded checksum.
  const artifactKey = settled.outputKey;
  if (!artifactKey) throw new Error("outputKey vanished on a ready job");
  const stored = await storageStat(artifactKey);
  if (!stored) throw new Error("the storage object exists");
  eq(stored.size, settled.outputBytes, "stored size == recorded size");
  const storedBytes = fs.readFileSync(await materialize(artifactKey));
  eq(sha256HexBytes(storedBytes), settled.outputSha256, "stored bytes hash == recorded sha256");

  // Project truth + scratch cleanup.
  const proj = await rawDb.studioProject.findUnique({ where: { id: fx.project.id } });
  eq(proj?.status, "ready", "project status ready");
  const scratchDir = path.join(_root, "uploads", "studio-compose-" + settled.id);
  ok(!fs.existsSync(scratchDir), "attempt scratch dir removed after success");
});

test("B.2 the composed artifact really plays: h264 + aac streams at the plan duration", async () => {
  const ready = await rawDb.renderJob.findFirst({
    where: { projectId: CLEANUP_PROJECT_IDS[0], state: "ready", outputKey: { not: null } },
  });
  if (!ready?.outputKey) throw new Error("the ready artifact from B.1");
  const artifactKey = ready.outputKey;
  const probe = await ffprobeJson(await materialize(artifactKey));
  const video = (probe.streams ?? []).find((s) => s.codec_type === "video");
  const audio = (probe.streams ?? []).find((s) => s.codec_type === "audio");
  eq(video?.codec_name, "h264", "h264 video stream");
  eq(audio?.codec_name, "aac", "aac audio stream");
  const durationMs = Math.round(Number(probe.format?.duration ?? 0) * 1000);
  ok(Math.abs(durationMs - 2400) <= 1500, `composed duration ~2400ms (probed ${durationMs}ms)`);
});

// --- C. failure honesty --------------------------------------------------------

suiteStart("C. failure honesty — a drifted asset never lands a ready");

let drifted: { orgId: string; projectId: string } | null = null;

test("C.1 an asset whose bytes no longer match its hash fails the render; no artifact, no ready", async () => {
  const fx = await makeRenderableProject({
    label: "drift",
    scenes: sceneSpecs(2, 1200),
    narrationSec: 2.4,
    withReceipt: true,
  });
  drifted = { orgId: fx.orgId, projectId: fx.project.id };

  // Corrupt the FIRST scene's image bytes AFTER the rows were written.
  const asset = await rawDb.assetRecord.findFirst({ where: { projectId: fx.project.id, assetId: "img-s1" } });
  if (!asset) throw new Error("asset row");
  fs.writeFileSync(safeAssetPath(asset.storageKey), Buffer.from("corrupted-bytes-not-a-png"));

  const jobDto = await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => startRender(fx.project.id));
  const settled = await settleJob(jobDto.id, "the drifted-asset render to settle");
  ok(["retryable-failure", "failed"].includes(settled.state), `honest failure state (got ${settled.state})`);
  eq(settled.failureClass, "provider-stale-asset", "failure class names the stale asset");
  eq(settled.outputKey, null, "no artifact key on a failed job");

  const proj = await rawDb.studioProject.findUnique({ where: { id: fx.project.id } });
  eq(proj?.status, "failed", "project status failed");
});

test("C.2 repair (make the bytes and the recorded hash agree again) then resume → the artifact lands", async () => {
  if (!drifted) throw new Error("the C.1 fixture");
  const fixture = drifted;
  const asset = await rawDb.assetRecord.findFirst({ where: { projectId: fixture.projectId, assetId: "img-s1" } });
  if (!asset) throw new Error("asset row from C.1");
  const made = await makeImageAsset(asset.projectId, asset.assetId, "steelblue");
  // The repair law: the asset row and the bytes agree again.
  await rawDb.assetRecord.update({ where: { id: asset.id }, data: { contentHash: made.contentHash } });

  const jobDto = await withCtx({ userId: FIXTURE_USER, organizationId: fixture.orgId, role: "owner" }, () => resumeRender(fixture.projectId));
  const settled = await settleJob(jobDto.id, "the repaired resume to settle");
  eq(settled.state, "ready", `resume after repair lands ready (failureDetail: ${settled.failureDetail ?? "none"})`);
  ok((settled.outputBytes ?? 0) > 0, "the artifact exists after the repair");
});

// --- D. the shared gate, end to end --------------------------------------------

suiteStart("D. startRender and resumeRender share the QC gate");

async function makeNeedsRepairProject(label: string): Promise<FixtureProject> {
  const fx = await makeRenderableProject({
    label,
    scenes: sceneSpecs(2, 1200),
    narrationSec: 2.4,
    withReceipt: true,
  });
  // Fabricate the failed history: a needs-repair job that ended a minute ago.
  await rawDb.renderJob.create({
    data: {
      projectId: fx.project.id,
      organizationId: fx.orgId,
      kind: resolveLane("classic").queueJobKind,
      state: "needs-repair",
      failureClass: "qc-failure",
      failureDetail: "QC gate failed — fixture",
      planFingerprint: fx.plan.fingerprint,
      label: "Needs repair",
      endedAt: new Date(Date.now() - 60_000),
    },
  });
  await rawDb.studioProject.update({ where: { id: fx.project.id }, data: { status: "needs-repair" } });
  return fx;
}

test("D.1 startRender refuses a needs-repair project with NO QC (412)", async () => {
  const fx = await makeNeedsRepairProject("gate-start-noqc");
  let thrown: unknown = null;
  try {
    await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => startRender(fx.project.id));
  } catch (err) {
    thrown = err;
  }
  ok(thrown instanceof HttpError, "HttpError thrown");
  eq((thrown as HttpError).status, 412, "status 412");
});

test("D.2 startRender refuses a stale-fingerprint QC report even when fresh and passing (412)", async () => {
  const fx = await makeNeedsRepairProject("gate-start-stalefp");
  await rawDb.qcReportRecord.create({
    data: {
      projectId: fx.project.id,
      organizationId: fx.orgId,
      overall: "pass",
      qcProfile: "classic-standard",
      planFingerprint: "c".repeat(64), // a DIFFERENT plan revision's fingerprint
      checksJson: "[]",
      ranAt: new Date(),
    },
  });
  let thrown: unknown = null;
  try {
    await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => startRender(fx.project.id));
  } catch (err) {
    thrown = err;
  }
  ok(thrown instanceof HttpError, "HttpError thrown");
  eq((thrown as HttpError).status, 412, "status 412");
  ok((thrown as HttpError).message.includes("fingerprint"), "the refusal names the fingerprint mismatch");
});

test("D.3 resumeRender (the historical gap) now refuses a needs-repair project with NO QC (412)", async () => {
  const fx = await makeNeedsRepairProject("gate-resume-noqc");
  let thrown: unknown = null;
  try {
    await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => resumeRender(fx.project.id));
  } catch (err) {
    thrown = err;
  }
  ok(thrown instanceof HttpError, "HttpError thrown");
  eq((thrown as HttpError).status, 412, "status 412");
});

test("D.4 resumeRender admits with a fresh, fingerprint-matched QC report — and the artifact lands", async () => {
  const fx = await makeNeedsRepairProject("gate-resume-fresh");
  await rawDb.qcReportRecord.create({
    data: {
      projectId: fx.project.id,
      organizationId: fx.orgId,
      overall: "pass",
      qcProfile: "classic-standard",
      planFingerprint: fx.plan.fingerprint,
      checksJson: "[]",
      ranAt: new Date(),
    },
  });
  const jobDto = await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => resumeRender(fx.project.id));
  eq(jobDto.state, "queued", "resume queues the job");
  const settled = await settleJob(jobDto.id, "the gated resume to settle");
  eq(settled.state, "ready", `the resumed render lands ready with a real artifact (failureDetail: ${settled.failureDetail ?? "none"})`);
  ok((settled.outputBytes ?? 0) > 0, "artifact bytes recorded");
});

// --- E. cancellation ------------------------------------------------------------

suiteStart("E. cancellation — mid-render cancel leaves nothing fake behind");

test("E.1 cancel lands; no artifact; scratch cleaned; project back to planned", async () => {
  const fx = await makeRenderableProject({
    label: "cancel",
    scenes: sceneSpecs(10, 1000), // ten 1s scenes — enough runway to cancel mid-loop
    narrationSec: 10,
    withReceipt: false,
  });
  const jobDto = await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => startRender(fx.project.id));
  // Cancel immediately — the checkpoints (per stage, per scene) honor it.
  await withCtx({ userId: FIXTURE_USER, organizationId: fx.orgId, role: "owner" }, () => cancelActiveRender(fx.project.id));

  const settled = await settleJob(jobDto.id, "the cancelled render to settle");
  eq(settled.state, "cancelled", "job state cancelled");
  eq(settled.outputKey, null, "no artifact on a cancelled job");

  const proj = await rawDb.studioProject.findUnique({ where: { id: fx.project.id } });
  eq(proj?.status, "planned", "project back to planned");
  const scratchDir = path.join(_root, "uploads", "studio-compose-" + settled.id);
  ok(!fs.existsSync(scratchDir), "attempt scratch dir removed after cancel");
});

// --- run ------------------------------------------------------------------------

for (const entry of PLAN) {
  if (entry.kind === "suite") {
    suite = entry.name;
    console.log(`\n◆ ${entry.name}`);
    continue;
  }
  try {
    await entry.fn();
    passed++;
    console.log(`  ✓ ${entry.name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`[${suite}] ${entry.name} — ${msg}`);
    console.error(`  ✗ ${entry.name} — ${msg}`);
  }
}

// --- teardown -------------------------------------------------------------------

try {
  for (const id of CLEANUP_PROJECT_IDS) {
    await rawDb.renderJob.deleteMany({ where: { projectId: id } }).catch(() => {});
    await rawDb.studioProject.delete({ where: { id } }).catch(() => {});
    // the artifact + asset bytes live under uploads/db trees — remove them
    fs.rmSync(path.join(_root, "uploads", "studio", id), { recursive: true, force: true });
    fs.rmSync(path.join(_root, "db", "assets", id), { recursive: true, force: true });
    fs.rmSync(path.join(_root, "uploads", `studio-compose-${id}`), { recursive: true, force: true });
  }
  for (const id of CLEANUP_ORG_IDS) await rawDb.organization.delete({ where: { id } }).catch(() => {});
} finally {
  await rawDb.$disconnect();
}

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
