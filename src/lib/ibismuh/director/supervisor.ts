// director/supervisor.ts — THE AI DIRECTOR'S SUPERVISORY LOOP (multi-engine
// S7, ADR 0003's step 3 — the roadmap Phase 6).
//
// THE LAW (the architecture doc §6, verbatim): after render+QC, the
// critic's findings become TARGETED SCENE-REVISION REQUESTS, each gated by
// the same human-approval seams that exist today. The loop PROPOSES;
// humans and walls decide. No automatic re-render loops (master prompt
// §13.10 — observability over autonomy).
//
// This module is the PURE core of that loop: critic dimensions + QC checks
// + the LANE CONTRACT compile into prioritized, targeted proposals — every
// one carrying its evidence and an operation that seats in the LANE'S OWN
// declared repairOperations (registry-driven targeting: an operation the
// lane does not declare is impossible here — the mapping refuses it).
//
// THE AUTONOMY WALL (the battery fs-checks it): this module has NO write
// path — no db import, no fetch, no persistence call. It cannot apply
// anything even by accident. The proposals ride the EXISTING human seams:
// the Director card's approve gates, the scene repair routes, the re-render
// button — all of which stay exactly where they are.
//
// The route that EXPOSES the proposals (POST /api/videos/[id]/director/
// supervise) is a read-only projection over the standing critic + QC
// evidence; persisting proposals into the scene-revisions chain is the
// named follow-up slice (the chain's append-only law deserves its own
// review, and the human gate must not regress to auto-apply while it
// lands).

import type { CriticDimension, CriticReport } from "../video-critic";
import type { QcCheck } from "../qc";
import { isLaneRepairOperation, resolveLaneOrNull, type VideoLaneContract } from "../lane-contracts";

/** The QC row shape the supervision reads (the qc.ts QcCheck, aliased to
 *  keep the module's own vocabulary). */
type QcCheckAlias = QcCheck;

// ---------------------------------------------------------------------------
// The proposal vocabulary
// ---------------------------------------------------------------------------

/** One targeted scene-revision REQUEST. Never an applied edit — a request
 *  a human routes through the existing seams. */
export interface SupervisorProposal {
  id: string;
  /** The critic dimension that demanded this proposal (the provenance). */
  dimension: string;
  /** The lane-declared repair operation this request routes through, or
   *  null when the fix is NOT a scene op (render-level / evidence-level —
   *  the declared non-scene actions below). */
  operation: string | null;
  /** The scene the request targets (1-based, the row's own index), or null
   *  for a doc-level request (an audio rebalance targets the mix, not one
   *  scene). The critic's evidence names the scene when it can. */
  sceneIndex: number | null;
  summary: string;
  /** The evidence rows that DEMAND this proposal (check ids, report facts
   *  — every proposal cites at least one; the battery pins it). */
  evidence: string[];
  /** hold dimensions outrank unmeasured ones (fix-first order). */
  priority: 1 | 2;
}

export interface SupervisionResult {
  /** The lane the targeting read (the registry-driven provenance). */
  lane: string | null;
  proposals: SupervisorProposal[];
  /** The honest declarations: unmeasurable evidence, refused mappings,
   *  the standing autonomy law itself. */
  declared: string[];
}

// ---------------------------------------------------------------------------
// The dimension → repair-operation mapping (registry-driven)
// ---------------------------------------------------------------------------

/** The candidate repair operations per critic dimension, IN PREFERENCE
 *  ORDER. The supervisor picks the FIRST candidate the lane actually
 *  declares; a lane that declares none yields operation null (a declared
 *  non-scene action), never an undeclared operation. */
const DIMENSION_OPERATIONS: Record<string, readonly string[]> = {
  technical: ["scene-timing", "scene-plan"],
  motion: ["beat-camera", "scene-timing", "component-doc"],
  audio: ["beat-timing", "music", "component-doc"],
  visual: ["scene-art", "beat-visual", "component-doc", "slide-content"],
  consistency: ["scene-art", "scene-plan", "component-doc"],
  narrative: ["scene-narration", "scene-plan", "slide-content"],
};

/** The check ids the battery emits that are RENDER-LEVEL (not a scene's
 *  fault) — a technical hold routes to a declared non-scene action. */
const RENDER_LEVEL_CHECKS = new Set(["playable", "aspect", "duration"]);

function operationFor(lane: VideoLaneContract | null, dimension: string): string | null {
  if (!lane) return null;
  const candidates = DIMENSION_OPERATIONS[dimension] ?? [];
  for (const candidate of candidates) {
    if (lane.repairOperations.includes(candidate)) return candidate;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The supervision (pure)
// ---------------------------------------------------------------------------

/** Compile the standing evidence into targeted, human-gated proposals.
 *  PURE — read-only over its inputs, no write path anywhere (the autonomy
 *  wall). `critic` is the standing critic report (may be absent — the QC
 *  checks alone still supervise); `checks` are the QC battery's rows. */
export function supervise(
  laneId: string | null,
  critic: CriticReport | null,
  checks: QcCheckAlias[],
): SupervisionResult {
  const declared: string[] = [
    "the loop proposes, never applies — every request routes through the existing human seams (the Director card's approve gates, the repair routes, the re-render button)",
  ];
  const lane = laneId ? resolveLaneOrNull(laneId) : null;
  if (laneId && !lane) {
    declared.push(`lane "${laneId}" is not a registry lane — targeting degrades to evidence-level proposals (fail closed)`);
  }

  const proposals: SupervisorProposal[] = [];
  let seq = 0;
  const push = (p: Omit<SupervisorProposal, "id">) => {
    seq += 1;
    proposals.push({ id: `sup-${seq}`, ...p });
  };

  // 1. The critic's HOLD dimensions — the fix-first priority tier.
  const dimensions: CriticDimension[] = critic?.dimensions ?? [];
  for (const d of dimensions) {
    if (d.status !== "hold") continue;
    const evidence = [...d.evidence, ...d.issues].filter((e) => e.trim().length > 0);
    const operation = operationFor(lane, d.id);
    // Scene targeting: the evidence names the scene when it can (the QC
    // checks and the consistency report carry scene facts); a dimension
    // whose evidence names no scene is a doc-level request.
    const sceneIndex = sceneFromEvidence(evidence, checks);
    const summary = d.issues[0] ?? `${d.id} holds`;
    if (operation) {
      push({
        dimension: d.id,
        operation,
        sceneIndex,
        summary: `${operation}: ${summary}`,
        evidence: evidence.slice(0, 6),
        priority: 1,
      });
    } else {
      const renderLevel = d.id === "technical" && evidence.some((e) => RENDER_LEVEL_CHECKS.has(e));
      push({
        dimension: d.id,
        operation: null,
        sceneIndex: renderLevel ? null : sceneIndex,
        summary: renderLevel
          ? `render-level fix before shipping: ${summary}`
          : `no ${laneId ?? "unknown"} lane operation declares this dimension — review through the existing surfaces: ${summary}`,
        evidence: evidence.slice(0, 6),
        priority: 1,
      });
      if (!renderLevel) {
        declared.push(`dimension "${d.id}" has no declared repair operation on lane "${laneId ?? "unknown"}" — the request stays evidence-level`);
      }
    }
  }

  // 2. The QC checks the critic could not see — failed rows become targeted
  //    requests too (the supervisory loop reads ALL the standing evidence,
  //    not just the critic's snapshot).
  const criticCheckIds = new Set(dimensions.flatMap((d) => d.evidence));
  for (const check of checks) {
    if (check.status !== "fail") continue;
    if (criticCheckIds.has(check.id)) continue; // already supervised above
    const dimension = dimensionForCheck(check.id);
    const operation = operationFor(lane, dimension);
    const sceneIndex = sceneFromEvidence([check.value], checks);
    push({
      dimension,
      operation,
      sceneIndex,
      summary: `${check.label}: ${check.value}`,
      evidence: [check.id, check.value].filter((e) => e.trim().length > 0),
      priority: 2,
    });
  }

  // 3. The unmeasured dimensions — honest gaps, never silent passes.
  for (const d of dimensions) {
    if (d.status !== "unmeasured" && d.status !== "unavailable") continue;
    push({
      dimension: d.id,
      operation: null,
      sceneIndex: null,
      summary: `${d.id} is ${d.status} — run the evidence pass before shipping (never a silent pass)`,
      evidence: d.evidence.length > 0 ? d.evidence : [`dimension ${d.id} carried no evidence rows`],
      priority: 2,
    });
  }

  if (proposals.length === 0) {
    declared.push("no hold, no bad check, no unmeasured dimension — the evidence carries nothing to supervise");
  }

  return { lane: laneId, proposals, declared };
}

/** The QC check id → critic dimension mapping (DIMENSION_CHECKS inverted —
 *  ONE source of classification, re-derived from the critic's own table). */
function dimensionForCheck(checkId: string): string {
  // The classification table lives in video-critic.ts; importing it here
  // would pull the critic's VLM pass into the supervisor's graph. The
  // battery pins THIS table against the critic's (zero-drift by test).
  const TABLE: Record<string, string> = {
    playable: "technical",
    aspect: "technical",
    duration: "technical",
    "black-frames": "technical",
    captions: "technical",
    "restricted-visual": "technical",
    "frozen-frames": "motion",
    "static-shots": "motion",
    stutter: "motion",
    "cut-alignment": "motion",
    flicker: "motion",
    "dead-air": "audio",
    loudness: "audio",
    "loudness-range": "audio",
    "true-peak": "audio",
    "tail-fade": "audio",
    "text-artifacts": "visual",
  };
  return TABLE[checkId] ?? "technical";
}

/** The scene a piece of evidence targets, when it names one (the QC value
 *  and the consistency findings carry "scene N" facts). */
function sceneFromEvidence(evidence: readonly string[], checks: QcCheckAlias[]): number | null {
  for (const row of [...evidence, ...checks.map((c) => c.value)]) {
    const m = /\bscene[ _-]?(\d+)\b/i.exec(row);
    if (m) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 1) return n;
    }
  }
  return null;
}

// The registry re-export (the battery pins the mapping against the lane
// vocabulary through the SAME import).
export { isLaneRepairOperation };
