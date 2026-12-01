// S100/P1 (2026-12) — the lease-fence integration test.
//
// Remote-review finding: "Queue lease fencing does not fence final artifact
// publication or video-row updates. A worker that loses its lease can
// continue into storage.putFromPath and unconditional render metadata
// writes while a retry may be running."
//
// This script proves the fix end-to-end against the real queue primitives
// and the real local storage driver, with a DETERMINISTIC interleave at the
// exact point of the race (the afterAttemptPublish hook):
//
//   1. A queued publish under lease T1 publishes its bytes attempt-
//      specifically; the reaper reclaims the row MID-PUBLISH (token → T2,
//      a retry pending); the stale worker's lease check fails and it
//      throws LeaseLostError — the FINAL key is never touched, the attempt
//      bytes are quarantined under the attempt key.
//   2. The stale worker's terminal outcome write (writeOutcomeIfLeased with
//      T1) affects ZERO rows — the retry owns the row.
//   3. The retry (lease T2) publishes + promotes cleanly: final key present,
//      its attempt key gone.
//   4. Direct (non-queued) callers keep the plain publish: no attempt key,
//      final key written, no lease needed.
//
// Run: npm run test:lease-fence   (needs the local SQLite DB)

import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const db = createPrisma();

let failed = false;
function ok(cond: unknown, msg: string): asserts cond {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failed = true;
    console.error(`  ✗ ${msg}`);
  }
}

async function main(): Promise<void> {
  console.log("◆ lease fence — attempt-specific publish + fenced outcomes (S100/P1)");

  const {
    createPendingJob,
    claimJob,
    renewLease,
    reapExpiredLeases,
    runWithJobLease,
    currentJobLease,
    writeOutcomeIfLeased,
    LeaseLostError,
  } = await import("../src/lib/ibismuh/queue.ts");
  const { registerDefaultHandlers } = await import("../src/lib/ibismuh/queue-handlers");
  const { publishLeasedArtifact } = await import("../src/lib/ibismuh/render.ts");
  const storage = await import("../src/lib/ibismuh/storage.ts");

  registerDefaultHandlers(); // reapExpiredLeases only reclaims handler kinds

  // ---- seed -------------------------------------------------------------
  const run = `lf${Date.now().toString(36)}`;
  const org = await db.organization.create({
    data: { name: `Lease Fence ${run}`, slug: `lease-fence-${run}` },
  });
  const user = await db.user.create({
    data: {
      email: `lease-fence-${run}@ibismuh.test`,
      passwordHash: "pbkdf2$120000$probe$probe",
      name: "Lease Fence Probe",
    },
  });
  await db.membership.create({
    data: { userId: user.id, organizationId: org.id, role: "owner" },
  });

  const { jobId } = await createPendingJob({
    organizationId: org.id,
    userId: user.id,
    kind: "render",
    entityId: `lease-fence-video-${run}`,
  });

  const videoId = `lease-fence-video-${run}`;
  const finalKey = `${videoId}/final.mp4`;

  // ---- 1. stale worker: reclamation interleaved mid-publish --------------
  console.log("\n— 1. A reclaimed worker cannot publish the final key");
  const claim1 = await claimJob(jobId, "probe-worker-1");
  ok(claim1.claimed, "attempt 1 claimed");
  const t1 = claim1.leaseToken;

  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "lease-fence-"));
  const artifact1 = path.join(tmp, "final-attempt-1.mp4");
  await fsp.writeFile(artifact1, Buffer.from("attempt-1-bytes"));

  let lostErr: unknown = null;
  try {
    await runWithJobLease(jobId, t1, () =>
      publishLeasedArtifact(videoId, finalKey, artifact1, {
        afterAttemptPublish: async () => {
          // The race, made deterministic: the reaper reclaims the row
          // BETWEEN the attempt publish and the lease check.
          await db.job.update({
            where: { id: jobId },
            data: { leaseExpiresAt: new Date(Date.now() - 1_000) },
          });
          const reaped = await reapExpiredLeases();
          ok(reaped >= 1, `the reaper reclaimed the row mid-publish (${reaped} row)`);
        },
      })
    );
  } catch (err) {
    lostErr = err;
  }
  ok(lostErr instanceof LeaseLostError, `the stale publish aborts with LeaseLostError (got: ${lostErr instanceof Error ? lostErr.name : lostErr})`);
  ok((await storage.stat(finalKey)) === null, "the FINAL key was never touched by the stale worker");
  const quarantined = await storage.stat(`${videoId}/.attempts/${t1}/final.mp4`);
  ok(quarantined !== null && quarantined.size > 0, "the stale attempt's bytes are quarantined under the attempt key");

  // ---- 2. the stale terminal write is fenced -----------------------------
  console.log("\n— 2. The stale worker's outcome write affects zero rows");
  const staleOutcome = await writeOutcomeIfLeased(jobId, t1, {
    status: "failed",
    endedAt: new Date(),
    error: "stale worker's outcome",
  });
  ok(staleOutcome === false, "writeOutcomeIfLeased with the dead token writes nothing");
  const rowAfterStale = await db.job.findUnique({ where: { id: jobId }, select: { status: true, error: true } });
  ok(rowAfterStale?.status === "pending", `the row stays pending for the retry (status="${rowAfterStale?.status}")`);

  // ---- 3. the retry publishes + promotes cleanly -------------------------
  console.log("\n— 3. The retry (new lease) publishes and promotes");
  const claim2 = await claimJob(jobId, "probe-worker-2");
  ok(claim2.claimed, "retry claimed");
  const t2 = claim2.leaseToken;
  ok(t2 > t1, `the fencing token is monotonic (${t1} → ${t2})`);

  const artifact2 = path.join(tmp, "final-attempt-2.mp4");
  await fsp.writeFile(artifact2, Buffer.from("attempt-2-bytes-RETRY"));

  await runWithJobLease(jobId, t2, () => publishLeasedArtifact(videoId, finalKey, artifact2));
  const finalStat = await storage.stat(finalKey);
  ok(finalStat !== null, "the retry's final key exists");
  ok(
    (await storage.get(finalKey)).toString("utf8") === "attempt-2-bytes-RETRY",
    "the final key holds the RETRY's bytes (the stale bytes never clobbered it)"
  );
  ok((await storage.stat(`${videoId}/.attempts/${t2}/final.mp4`)) === null, "the retry's attempt key was consumed by the promote");

  // A live lease still renews through the fence (check-and-extend) — while
  // the row is still RUNNING, i.e. before the terminal write below.
  ok(await renewLease(jobId, t2) === true, "renewLease with the current token succeeds (check-and-extend)");

  const outcome2 = await writeOutcomeIfLeased(jobId, t2, { status: "done", endedAt: new Date(), progress: 1, error: null });
  ok(outcome2 === true, "the retry's outcome write lands (current token)");

  // ---- 4. direct (non-queued) callers keep the plain publish -------------
  console.log("\n— 4. Direct callers (no job context) publish unfenced");
  ok(currentJobLease() === null, "no lease context outside a job body");
  const directKey = `${videoId}/preview.mp4`;
  const directFile = path.join(tmp, "preview.mp4");
  await fsp.writeFile(directFile, Buffer.from("direct-bytes"));
  await publishLeasedArtifact(videoId, directKey, directFile);
  ok((await storage.stat(directKey)) !== null, "direct publish writes the final key outright");
  ok((await storage.stat(`${videoId}/.attempts/0/preview.mp4`)) === null, "no attempt key was created without a lease");

  // ---- cleanup ------------------------------------------------------------
  await storage.removePrefix(videoId);
  await db.job.delete({ where: { id: jobId } }).catch(() => {});
  await fsp.rm(tmp, { recursive: true, force: true });
  await db.organization.delete({ where: { id: org.id } }).catch(() => {});
  await db.user.delete({ where: { id: user.id } }).catch(() => {});
  await db.$disconnect?.();

  console.log("");
  if (failed) {
    console.error("✗ lease-fence suite FAILED");
    process.exit(1);
  }
  console.log("✓ lease-fence suite passed");
}

main().catch((err) => {
  console.error("lease-fence suite crashed:", err);
  process.exit(1);
});
