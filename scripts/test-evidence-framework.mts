#!/usr/bin/env node
/**
 * test-evidence-framework.mts — the P6 evidence receipt schema + the shared
 * technical QC checker, pinned. The laws:
 *   - the status vocabulary is the P6 prompt's EXACTLY (9 statuses);
 *   - the validator refuses unknown statuses, unknown lanes, unmeasured
 *     outputs, SILENT fallbacks and promotion-shaped lies (a PRODUCTION
 *     APPROVED without recorded human verdicts cannot exist);
 *   - the overall status is the WEAKEST dimension — promotion is never
 *     inferred;
 *   - the shared technical QC runs ffprobe + a full decode + a black-frame
 *     scan on a REAL committed artifact (the whiteboard golden) and fails
 *     closed against a WRONG expectation.
 *
 * Run: npm run test:evidence-framework
 */
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { execFileSync } from "node:child_process";

import {
  EVIDENCE_STATUSES,
  buildEvidenceReceipt,
  validateEvidenceReceipt,
  evidenceOverallStatus,
  type EvidenceReceipt,
} from "../src/lib/ibismuh/evidence/receipt";
import { runTechnicalQc } from "./evidence-techqa.mts";
import { currentLaneContractStamp } from "../src/lib/ibismuh/lane-contracts";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const COMMIT = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();

const base = {
  lane: "whiteboard" as const,
  renderedAtCommit: COMMIT,
  plannerRevision: COMMIT,
  rendererRevision: COMMIT,
  productionBrief: { title: "t", subject: "s", objective: "o", durationTargetSec: 45 },
  assetProvenance: ["library:base"],
  providerUsage: { requested: ["llm", "tts"], used: [] as string[], costStatus: "blocked-no-key" as const },
  fallbackDeclarations: [
    { dimension: "narration", intended: "real TTS voice", actual: "receipted synthetic slots", reason: "no provider key in the evidence environment (BLOCKED, declared)" },
    { dimension: "plan", intended: "live LLM planner", actual: "committed deterministic fixture plan", reason: "no provider key; the zero-AI render path is the declared substrate" },
  ],
};

async function main(): Promise<void> {
  console.log("— the status vocabulary —");
  check(
    "the vocabulary is the P6 prompt's exactly (9 statuses, in order)",
    JSON.stringify(EVIDENCE_STATUSES) ===
      JSON.stringify([
        "NOT STARTED",
        "IN PROGRESS",
        "BLOCKED",
        "FALLBACK RENDERED",
        "RENDERED",
        "MACHINE VERIFIED",
        "AGENT INSPECTED",
        "HUMAN REVIEWED",
        "PRODUCTION APPROVED",
      ]),
    EVIDENCE_STATUSES.join(" / ")
  );

  console.log("— the receipt validator's fail-closed laws —");
  const r = buildEvidenceReceipt(base);
  check("a declared-fallback receipt validates (the honest degradation shape)", validateEvidenceReceipt(r) === null);

  const unknownStatus = { ...r, technicalQc: { status: "PASSED" as unknown as EvidenceReceipt["technicalQc"], checks: [], reportPath: null } };
  check("an UNKNOWN status is refused (PASSED is not in the vocabulary)", validateEvidenceReceipt(unknownStatus) !== null, validateEvidenceReceipt(unknownStatus) ?? "");

  const unknownLane = { ...r, lane: "tubeforge" as unknown as EvidenceReceipt["lane"] };
  check("an unknown lane is refused", validateEvidenceReceipt(unknownLane) !== null, validateEvidenceReceipt(unknownLane) ?? "");

  const unmeasured: EvidenceReceipt = {
    ...r,
    output: { path: "x.mp4", durationMs: 0, width: 0, height: 0, aspect: "16:9", fps: 24, videoCodec: "", audioCodec: null, sha256: "" },
  };
  check("a rendered output WITHOUT the measured container block is refused", validateEvidenceReceipt(unmeasured) !== null, validateEvidenceReceipt(unmeasured) ?? "");

  const silentFallback = { ...r, fallbackDeclarations: [] };
  check("a requested-but-unexercised capability with NO fallback declaration is refused", validateEvidenceReceipt(silentFallback) !== null, validateEvidenceReceipt(silentFallback) ?? "");

  const noReviewer: EvidenceReceipt = { ...r, humanReview: { status: "HUMAN REVIEWED", checklistRef: null, reviewer: null, verdicts: null } };
  check("HUMAN REVIEWED without a reviewer name is refused", validateEvidenceReceipt(noReviewer) !== null, validateEvidenceReceipt(noReviewer) ?? "");

  const selfApproved: EvidenceReceipt = {
    ...r,
    humanReview: { status: "PRODUCTION APPROVED", checklistRef: null, reviewer: "the-agent-itself", verdicts: null },
  };
  check("PRODUCTION APPROVED without recorded verdicts is refused (the schema cannot lie)", validateEvidenceReceipt(selfApproved) !== null, validateEvidenceReceipt(selfApproved) ?? "");

  console.log("— the overall status is the WEAKEST dimension —");
  const partial: EvidenceReceipt = {
    ...r,
    output: { path: "x.mp4", durationMs: 45_000, width: 1920, height: 1080, aspect: "16:9", fps: 24, videoCodec: "h264", audioCodec: "aac", sha256: "ab" },
    technicalQc: { status: "MACHINE VERIFIED", checks: [], reportPath: null },
    agentInspection: { status: "AGENT INSPECTED", findings: [], framesDir: null },
    humanReview: { status: "NOT STARTED", checklistRef: null, reviewer: null, verdicts: null },
  };
  check("rendered + machine-verified + agent-inspected but review NOT STARTED → overall AGENT INSPECTED (not higher)", evidenceOverallStatus(partial) === "AGENT INSPECTED", evidenceOverallStatus(partial));
  const withHuman: EvidenceReceipt = {
    ...partial,
    humanReview: { status: "HUMAN REVIEWED", checklistRef: "docs/whiteboard/p5-human-visual-review-checklist.md", reviewer: "a-human", verdicts: { "one coherent hand": "PASS" } },
  };
  check("human-reviewed lifts the ceiling only when the verdicts are recorded", evidenceOverallStatus(withHuman) === "HUMAN REVIEWED", evidenceOverallStatus(withHuman));
  const selfApprovedFull: EvidenceReceipt = {
    ...withHuman,
    humanReview: { status: "PRODUCTION APPROVED", checklistRef: "docs/whiteboard/p5-human-visual-review-checklist.md", reviewer: "a-human", verdicts: { "one coherent hand": "PASS" } },
  };
  check(
    "declared fallbacks CAP the ceiling at HUMAN REVIEWED — a fallback render is never production-approved",
    evidenceOverallStatus(selfApprovedFull) === "HUMAN REVIEWED",
    evidenceOverallStatus(selfApprovedFull)
  );
  const blockedR: EvidenceReceipt = { ...partial, technicalQc: { status: "BLOCKED", checks: [], reportPath: null } };
  check("any BLOCKED dimension pins the whole receipt at BLOCKED", evidenceOverallStatus(blockedR) === "BLOCKED", evidenceOverallStatus(blockedR));

  console.log("— the shared technical QC on a REAL committed artifact —");
  const golden = path.resolve("scripts/golden/s165/whiteboard-golden.mp4");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "evqc-"));
  const goodExpect = { width: 640, height: 360, fps: 24, hasAudio: false, maxBlackFrames: 0 };
  const good = await runTechnicalQc(golden, goodExpect);
  check("the committed whiteboard golden passes the shared QC (valid media, dims, declared fps, clean decode, no black)", good.verdict === "pass", good.checks.filter((c) => !c.passed).map((c) => `${c.id}: ${c.detail}`).join("; "));
  const wrongExpect = { ...goodExpect, fps: 30 };
  const wrong = await runTechnicalQc(golden, wrongExpect);
  check("the QC FAILS CLOSED against a wrong expectation (imposed 30 fps refused)", wrong.verdict === "fail", wrong.checks.find((c) => c.id === "frame-rate")?.detail ?? "");
  fs.rmSync(tmp, { recursive: true, force: true });

  check("the receipt stamps the CURRENT lane contract (v3, the live fingerprint)", r.laneContractVersion === 3 && r.laneContractStamp === currentLaneContractStamp().fingerprint, `v${r.laneContractVersion} ${r.laneContractStamp.slice(0, 12)}…`);

  console.log(`\nevidence-framework: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("battery crashed:", e);
  process.exit(2);
});
