// render-eligibility.ts — THE ONE RENDER QC GATE (ADR 0002 D4).
//
// Historical defect: startRender applied a fresh-QC requirement for a
// needs-repair last job, but resumeRender accepted that state with no gate
// at all, and neither compared the QC report's planFingerprint to the plan
// being queued — a stale-but-passing report (or one stamped for a different
// plan revision) could clear the gate.
//
// THE LAW: one pure decision function, consumed by EVERY render entry
// point (start, resume), evaluated inside the same transaction that
// allocates the job row (TOCTOU close-out). A needs-repair render requires
// a QC report that is (a) newer than the failure, (b) passing, and
// (c) stamped for the EXACT immutable plan fingerprint being queued.
// A stale passing report satisfies nothing.

export interface QcGateReport {
  ranAt: Date;
  overall: string;
  planFingerprint: string | null;
}

export interface QcGateLastJob {
  state: string;
  endedAt: Date | null;
  createdAt: Date;
}

export type QcGateDecision =
  | { eligible: true; code: "ok"; message: "" }
  | { eligible: false; code: "qc-fresh-required"; message: string }
  | { eligible: false; code: "qc-stale-fingerprint"; message: string };

/**
 * The pure gate. `now` is injectable for deterministic tests.
 *
 * Only a last job in "needs-repair" demands fresh QC — every other resumable
 * state (cancelled / failed / retryable-failure) re-enters the pipeline and
 * re-runs the qc-report stage anyway, and a standing "ready" job re-runs
 * only changed stages. The needs-repair state is the one that records a QC
 * verdict as the REASON for the failure, so re-entry must prove the defect
 * was repaired against the exact plan now being queued.
 */
export function evaluateQcGate(params: {
  lastJob: QcGateLastJob | null;
  qc: QcGateReport | null;
  planFingerprint: string;
  now?: Date;
}): QcGateDecision {
  const { lastJob, qc, planFingerprint } = params;
  if (!lastJob || lastJob.state !== "needs-repair") return { eligible: true, code: "ok", message: "" };

  const gateTime = (lastJob.endedAt ?? lastJob.createdAt).getTime();
  const fresh = Boolean(qc && qc.ranAt.getTime() > gateTime);
  const passing = Boolean(qc && qc.overall !== "fail");
  const matching = Boolean(qc && qc.planFingerprint === planFingerprint);

  if (!qc || !fresh || !passing) {
    return {
      eligible: false,
      code: "qc-fresh-required",
      message: qc
        ? `QC re-run required before restarting a needs-repair render — the standing report (${qc.overall}, ${qc.ranAt.toISOString()}) predates the failure or failed itself; run QC first`
        : "QC re-run required before restarting a needs-repair render — no QC report exists; run QC first",
    };
  }
  if (!matching) {
    return {
      eligible: false,
      code: "qc-stale-fingerprint",
      message: `QC re-run required before restarting a needs-repair render — the standing report certifies fingerprint ${String(qc.planFingerprint).slice(0, 12)} but the queued plan fingerprint is ${planFingerprint.slice(0, 12)}; run QC against the current plan`,
    };
  }
  return { eligible: true, code: "ok", message: "" };
}
