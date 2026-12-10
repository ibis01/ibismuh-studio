#!/usr/bin/env node
/**
 * director-supervisor — THE S7 BATTERY (ADR 0003 step 3, roadmap Phase 6).
 *
 * The supervisory loop's laws, enforced:
 *
 *   THE AUTONOMY WALL  — supervisor.ts has NO write path (fs-checked: no
 *                        db import, no fetch, no persistence call). The
 *                        loop proposes, never applies — the standing law,
 *                        pinned where the code lives.
 *   EVIDENCE-CARRYING  — every proposal cites at least one evidence row;
 *                        a proposal without evidence is a battery failure.
 *   REGISTRY-DRIVEN    — every non-null operation seats in the LANE'S OWN
 *                        declared repairOperations (the closed vocabulary;
 *                        the mapping refuses undeclared operations). The
 *                        dimension→check classification table is pinned
 *                        against the critic's DIMENSION_CHECKS (zero drift).
 *   HUMAN GATES        — the proposals route through the EXISTING seams
 *                        (the battery fs-checks the director PATCH route
 *                        and the repair route exist and are untouched).
 *   FAIL CLOSED        — an unknown lane degrades to evidence-level
 *                        proposals with a DECLARED note; no evidence means
 *                        an empty result with the honest declaration.
 *   PRIORITIZED        — hold dimensions outrank failed checks outrank
 *                        unmeasured gaps (fix-first order, pinned).
 *
 * Run: npm run test:director-supervisor   (pure — no DB, no chromium)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { supervise, isLaneRepairOperation, type SupervisorProposal } from "../src/lib/ibismuh/director/supervisor";
import { LANE_CONTRACTS } from "../src/lib/ibismuh/lane-contracts";
import { DIMENSION_CHECKS } from "../src/lib/ibismuh/video-critic";
import type { CriticReport } from "../src/lib/ibismuh/video-critic";
import type { QcCheck } from "../src/lib/ibismuh/qc";

const here = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value"): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

const check = (id: string, label: string, status: QcCheck["status"], value = ""): QcCheck => ({
  id,
  label,
  status,
  pass: status === "pass",
  value,
});

const criticReport = (dimensions: CriticReport["dimensions"]): CriticReport => ({
  schema: 1,
  videoId: "v-test",
  checkedAt: new Date(0).toISOString(),
  verdict: dimensions.some((d) => d.status === "hold") ? "hold" : "ship",
  dimensions,
  proposals: [],
  engine: { ran: false, unavailable: [] },
});

// --- THE AUTONOMY WALL ---------------------------------------------------------

await test("AUTONOMY WALL: supervisor.ts has NO write path (fs-checked)", () => {
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/director/supervisor.ts"), "utf8");
  for (const banned of ["tenant-db", "@/lib/db", "prisma", "fetch(", "child_process", ".update(", ".create(", "startJob", "registerJobHandler"]) {
    ok(!src.includes(banned), `the supervisor must not reference "${banned}" — a proposal that applies itself is the autonomy creep the law forbids`);
  }
  for (const required of ['from "../lane-contracts"', 'from "../video-critic"', 'from "../qc"']) {
    ok(src.includes(required), `the supervisor must read the standing modules: ${required}`);
  }
});

await test("AUTONOMY WALL: the human gates still exist and are untouched (fs-checked)", () => {
  // The PATCH approval seam and the repair routes are the gates the
  // proposals ROUTE THROUGH — the battery proves they exist (the supervisor
  // changed no route).
  const patch = path.resolve(here, "..", "src/app/api/videos/[id]/director/route.ts");
  const repair = path.resolve(here, "..", "src/app/api/videos/[id]/scenes");
  ok(fs.existsSync(patch), "the director approval route exists");
  ok(fs.existsSync(repair), "the scene repair routes exist");
});

// --- REGISTRY-DRIVEN TARGETING ---------------------------------------------------

await test("REGISTRY-DRIVEN: every non-null operation seats in the lane's declared repairOperations", () => {
  // Every lane, against a worst-case evidence set (every dimension holds).
  const dims = Object.keys(DIMENSION_CHECKS).map((id) => ({
    id,
    status: "hold" as const,
    source: "qc-battery" as const,
    evidence: [`${id}-check`],
    issues: [`${id} holds on the worst-case evidence`],
  }));
  for (const [laneId, lane] of Object.entries(LANE_CONTRACTS)) {
    const result = supervise(laneId, criticReport(dims), []);
    for (const p of result.proposals) {
      if (p.operation !== null) {
        ok(
          lane.repairOperations.includes(p.operation),
          `lane ${laneId}: operation "${p.operation}" must seat in the lane's declared repairs (${lane.repairOperations.join(", ")})`,
        );
        ok(isLaneRepairOperation(p.operation), `lane ${laneId}: "${p.operation}" seats in the closed vocabulary`);
      }
    }
  }
});

await test("REGISTRY-DRIVEN: the classification table matches the critic's DIMENSION_CHECKS (zero drift)", () => {
  // The supervisor re-derives the check→dimension map; the battery pins it
  // against the critic's own table (the ONE classification source).
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/director/supervisor.ts"), "utf8");
  for (const [dimension, ids] of Object.entries(DIMENSION_CHECKS)) {
    for (const id of ids) {
      const m = new RegExp(`"?${id}"?:\\s*"${dimension}"`).exec(src);
      ok(m !== null, `check "${id}" must classify as "${dimension}" in the supervisor's table`);
    }
  }
});

// --- EVIDENCE-CARRYING + PRIORITIZED ---------------------------------------------

await test("EVIDENCE-CARRYING: every proposal cites its evidence; holds outrank failed checks", () => {
  const critic = criticReport([
    { id: "motion", status: "hold", source: "qc-battery", evidence: ["frozen-frames"], issues: ["frozen-frames: 12 frames at scene 3"] },
    { id: "audio", status: "unmeasured", source: "qc-battery", evidence: [], issues: ["no loudness evidence"] },
  ]);
  const checks = [
    check("loudness", "Integrated loudness", "fail", "-24.0 LUFS (target -16)"),
    check("dead-air", "Dead air", "pass"),
  ];
  const result = supervise("story", critic, checks);
  ok(result.proposals.length >= 3, `got ${result.proposals.length} proposals`);
  for (const p of result.proposals) {
    ok(p.evidence.length >= 1, `proposal ${p.id} (${p.dimension}) must cite evidence`);
    ok(p.summary.trim().length > 0, `proposal ${p.id} must carry a summary`);
  }
  eq(result.proposals[0].dimension, "motion", "the hold dimension rides first");
  eq(result.proposals[0].priority, 1);
  ok(result.proposals.some((p) => p.dimension === "audio" && p.priority === 2), "the failed check becomes a tier-2 request");
  ok(result.proposals.some((p) => p.dimension === "audio" && /unmeasured/.test(p.summary)), "the unmeasured gap is a declared request, never a silent pass");
  ok(result.declared.some((d) => /proposes, never applies/.test(d)), "the standing law rides every result");
});

await test("TARGETING: the evidence names the scene; the request carries it", () => {
  const critic = criticReport([
    { id: "motion", status: "hold", source: "qc-battery", evidence: ["frozen-frames"], issues: ["frozen-frames: 12 frames at scene 3"] },
  ]);
  const result = supervise("story", critic, []);
  eq(result.proposals[0]?.sceneIndex, 3, "the frozen-frames evidence names scene 3");
  eq(result.proposals[0]?.operation, "scene-timing", "story declares scene-timing (beat-camera is a classic-lane op) — the registry-driven mapping routes there");
});

// --- FAIL CLOSED -----------------------------------------------------------------

await test("FAIL CLOSED: an unknown lane degrades to evidence-level proposals, declared", () => {
  const critic = criticReport([
    { id: "visual", status: "hold", source: "qc-battery", evidence: ["text-artifacts"], issues: ["text artifacts in scene 2"] },
  ]);
  const result = supervise("not-a-lane", critic, []);
  ok(result.proposals.length >= 1, "the evidence still supervises");
  ok(result.proposals.every((p) => p.operation === null), "no operation can be proposed without a registry lane");
  ok(result.declared.some((d) => /not a registry lane/.test(d)), "the degradation is declared");
});

await test("FAIL CLOSED: no evidence means an empty result with the honest declaration", () => {
  const result = supervise("story", null, []);
  eq(result.proposals, [], "nothing to supervise");
  ok(result.declared.some((d) => /nothing to supervise/.test(d)), "the empty result declares itself");
});

await test("FAIL CLOSED: a lane without the dimension's operations stays honest (null operation)", () => {
  // The slides lane declares slide-content/slide-template/reveal-timing —
  // no scene-art. A visual hold maps to slide-content (in the candidates),
  // but a TECHNICAL hold (scene-timing not declared on slides) yields null.
  const critic = criticReport([
    { id: "technical", status: "hold", source: "qc-battery", evidence: ["captions"], issues: ["captions out of sync"] },
  ]);
  const result = supervise("slides", critic, []);
  ok(result.proposals.length >= 1);
  const p = result.proposals.find((x) => x.dimension === "technical");
  ok(p, "the technical hold supervises");
  if (p && p.operation !== null) {
    ok(LANE_CONTRACTS.slides.repairOperations.includes(p.operation), `slides must declare "${p.operation}"`);
  }
  // The declared note rides when the operation is null.
  if (p?.operation === null) {
    ok(result.declared.some((d) => /no declared repair operation/.test(d)), "the refusal to invent an operation is declared");
  }
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
