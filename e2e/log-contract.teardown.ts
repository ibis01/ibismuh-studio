// Playwright globalTeardown (Phase 1.4) — the server-log contract gate.
//
// Runs AFTER every spec (even when all browser assertions passed): the
// harness server log (tee'd by scripts/e2e-web-server.mjs) is classified
// against the explicit contract in scripts/classify-e2e-server-log.mjs.
// A forbidden line — Prisma P2003/FK, an uncaught exception, an
// unexplained 5xx — or an unknown error-signal line fails the whole run
// with a nonzero exit, so the CI step cannot green-wash server-side
// integrity defects. The compact receipt lands in
// test-results/log-classification.json for artifact upload.
//
// Phase 0 (R-1 follow-up): the thrown error now CARRIES the offending
// lines (up to 8, straight from the receipt). The #387 forensic session
// lost the evidence to an auth-gated job log: the annotation said only
// "see the JSON artifact". With the lines embedded in the error message,
// the failure is self-describing everywhere the error is rendered — the
// GitHub annotation, the job log, the local terminal — and the
// classification decision (fix the emitter vs declare the class) can be
// made from the annotation alone.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

interface Receipt {
  offenders?: { verdict: string; cls: string; line: string }[];
}

export default function globalTeardown() {
  const res = spawnSync("node", ["scripts/classify-e2e-server-log.mjs"], {
    stdio: "inherit",
    env: process.env,
  });
  if (res.error) throw new Error(`log-contract classifier failed to start: ${String(res.error)}`);
  if (res.status !== 0) {
    let detail = "";
    try {
      const receipt = JSON.parse(
        readFileSync("test-results/log-classification.json", "utf8")
      ) as Receipt;
      const offenders = receipt.offenders ?? [];
      if (offenders.length) {
        detail =
          " offending lines (first " +
          Math.min(8, offenders.length) +
          "):\n" +
          offenders
            .slice(0, 8)
            .map((o) => `  [${o.verdict}/${o.cls}] ${o.line}`)
            .join("\n") +
          (offenders.length > 8 ? `\n  … and ${offenders.length - 8} more` : "");
      }
    } catch {
      detail = " (receipt unreadable — see test-results/log-classification.json if it exists)";
    }
    throw new Error(
      `E2E server-log contract FAILED (classifier exit ${res.status}) — forbidden or unknown server-side errors were emitted during this run.${detail}`
    );
  }
}
