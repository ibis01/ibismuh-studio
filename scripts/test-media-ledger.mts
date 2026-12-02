import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";

// The 2026-12 review's ticket 7 — the canonical media/rights ledger's
// DB-backed exit criteria (the scene-revisions/billing battery pattern:
// real SQLite DB, real lib calls, fixtures cleaned up on exit).
//
//   1. THE LICENSE LAW   — a ref without a license label records NOTHING.
//   2. THE MAPPING       — the StockRef → MediaAsset row mapping is exact
//                          (kind/sourceKind/provider/hash/bytes/dims/license
//                          evidence/attribution/rightsStatus=unreviewed).
//   3. THE UPSERT LAW    — the same (org, video, provider, providerAssetId)
//                          refreshes ONE asset row; the decision history
//                          still grows (append-only).
//   4. THE REPLACEMENT   — a replacement decision carries its reason.
//   5. THE LEGACY FALLBACK — refs without a providerId key on storageKey,
//                          never duplicating.
//   6. THE STATE MACHINE — rights review flips state with actor + timestamp;
//                          unknown statuses are refused, nothing written.
//   7. THE COMPOSITE LAW — a cross-tenant decision row is unrepresentable
//                          (the s127 FK rejects it at the DATABASE).
//   8. THE CASCADE       — deleting the org removes assets + decisions.
//   9. THE REGISTRATION  — both models live in ORG_SCOPED_MODELS (the
//                          tenant-registry scan would fail otherwise).
//  10. THE REPLAY LAW    — the migration ships every artifact inside
//                          IF NOT EXISTS (no sentinel needed, replay-safe).
//
// Run: npm run test:media-ledger   (needs the local SQLite DB; part of check)

const rawDb = createPrisma();

import {
  MEDIA_RIGHTS_STATUSES,
  recordStockAssetAndDecision,
  reviewMediaAssetRights,
  stockLicenseUrl,
} from "../src/lib/ibismuh/media-ledger";
import { ORG_SCOPED_MODELS } from "../src/lib/ibismuh/tenant-db";
import { withCtx } from "../src/lib/ibismuh/tenant";
import fs from "node:fs";
import type { StockRef } from "../src/lib/ibismuh/types";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`[${suite}] ${name}: ${msg}`);
    console.error(`  ✗ ${name}: ${msg}`);
  }
}

function eq<T>(actual: T, expected: T, label = "value") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// --- fixtures ---------------------------------------------------------------

const MARK = `ml_${Date.now().toString(36)}`;
const CLEANUP_ORG_IDS: string[] = [];

async function makeOrg(): Promise<{ organizationId: string; videoId: string }> {
  const org = await rawDb.organization.create({
    data: { name: `ML fixture ${MARK}-${CLEANUP_ORG_IDS.length}`, slug: `ml-${MARK}-${CLEANUP_ORG_IDS.length}` },
  });
  CLEANUP_ORG_IDS.push(org.id);
  const video = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "ML fixture topic",
      niche: "history",
      format: "story",
      scenes: JSON.stringify([]),
      hasVoiceover: false,
    },
  });
  return { organizationId: org.id, videoId: video.id };
}

function mkRef(over: Partial<StockRef> = {}): StockRef {
  return {
    source: "pexels",
    file: "stock-01.mp4",
    query: "ocean waves",
    credit: "Footage by Ada Lovelace (Pexels)",
    pageUrl: "https://www.pexels.com/video/2011445/",
    durationSec: 12,
    license: "Pexels License",
    providerId: "2011445",
    width: 1920,
    height: 1080,
    verification: {
      framesSampled: 4,
      framesPassed: 4,
      motionDelta: 22.5,
      verdict: "pass",
      summary: "multi-frame pass",
    },
    ...over,
  };
}


/** The full TenantCtx the ALS requires (userId + organizationId + role). */
function asTenant(organizationId: string): { userId: string; organizationId: string; role: string } {
  return { userId: "battery-user", organizationId, role: "owner" };
}

const CANDIDATE = JSON.stringify([
  { source: "pexels", id: "2011445", durationSec: 12, matchedQueries: ["ocean waves"] },
]);

// --- the battery ------------------------------------------------------------

suiteStart("media rights ledger — the record-first provenance law (2026-12 review ticket 7)");

await test("THE LICENSE LAW: a ref without a license label records nothing", async () => {
  const fx = await makeOrg();
  const id = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ license: undefined, providerId: "no-license-1" }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
      queries: ["ocean waves"],
    })
  );
  eq(id, null, "suppressed — returns null");
  const assets = await rawDb.mediaAsset.count({ where: { videoId: fx.videoId } });
  eq(assets, 0, "no MediaAsset row");
  const decisions = await rawDb.sceneMediaDecision.count({ where: { videoId: fx.videoId } });
  eq(decisions, 0, "no decision row");
});

await test("THE MAPPING: the StockRef → MediaAsset row is exact, the decision rides along", async () => {
  const fx = await makeOrg();
  const assetId = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 2,
      sceneId: "scene_ml_2",
      ref: mkRef(),
      storageKey: `${fx.videoId}/stock-02.mp4`,
      contentHash: "abc123hash",
      bytes: 4_200_000,
      queries: ["ocean waves", "aerial coast"],
      candidateJson: CANDIDATE,
    })
  );
  ok(assetId, "an asset id came back");
  const asset = await rawDb.mediaAsset.findUnique({ where: { id: assetId } });
  ok(asset, "the row exists");
  eq(asset.kind, "video", "kind");
  eq(asset.sourceKind, "stock", "sourceKind");
  eq(asset.provider, "pexels", "provider");
  eq(asset.providerAssetId, "2011445", "providerAssetId");
  eq(asset.sourcePageUrl, "https://www.pexels.com/video/2011445/", "sourcePageUrl");
  eq(asset.storageKey, `${fx.videoId}/stock-02.mp4`, "storageKey");
  eq(asset.contentHash, "abc123hash", "contentHash");
  eq(asset.bytes, 4_200_000, "bytes");
  eq(asset.width, 1920, "width");
  eq(asset.height, 1080, "height");
  eq(asset.durationMs, 12_000, "durationMs (sec → ms)");
  eq(asset.licenseLabel, "Pexels License", "licenseLabel");
  eq(asset.licenseUrl, stockLicenseUrl("pexels"), "the canonical license URL rides the map");
  eq(asset.attributionRequired, false, "attribution appreciated, not required — the credit line is still recorded");
  eq(asset.attributionText, "Footage by Ada Lovelace (Pexels)", "attributionText = the credit line");
  eq(asset.rightsStatus, "unreviewed", "THE HONEST DEFAULT — never a generic green badge");
  eq(asset.verificationStatus, "pass", "verificationStatus");
  ok(asset.verificationJson != null && JSON.parse(asset.verificationJson).framesSampled === 4, "verification evidence carried");
  eq(asset.requestJson != null ? JSON.parse(asset.requestJson).queries.length : null, 2, "the request snapshot carried");
  eq(asset.videoId, fx.videoId, "videoId");
  eq(asset.organizationId, fx.organizationId, "organizationId");

  const decision = await rawDb.sceneMediaDecision.findFirst({ where: { videoId: fx.videoId } });
  ok(decision, "the decision row exists");
  eq(decision.assetId, assetId, "the decision points at the asset");
  eq(decision.sceneIndex, 2, "sceneIndex");
  eq(decision.sceneId, "scene_ml_2", "sceneId");
  eq(decision.status, "selected", "status");
  eq(decision.actor, "stock-run", "the automated actor");
  eq(decision.lockState, "unlocked", "lockState");
  eq(decision.replacementReason, null, "a first placement has no replacement reason");
  ok(decision.candidateJson != null && JSON.parse(decision.candidateJson).length === 1, "the ranked snapshot carried");
});

await test("THE UPSERT LAW: same source clip refreshes ONE asset row; history still grows", async () => {
  const fx = await makeOrg();
  const first = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef(),
      storageKey: `${fx.videoId}/stock-01.mp4`,
      bytes: 100,
    })
  );
  const second = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ verification: { framesSampled: 6, framesPassed: 6, motionDelta: 30, verdict: "pass", summary: "re-check" } }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
      bytes: 200,
    })
  );
  eq(second, first, "the SAME asset row is refreshed");
  const assets = await rawDb.mediaAsset.count({ where: { videoId: fx.videoId } });
  eq(assets, 1, "one MediaAsset row — no duplicates");
  ok(first, "first placement recorded");
  ok(second, "second placement recorded");
  const refreshed = await rawDb.mediaAsset.findUnique({ where: { id: first } });
  ok(refreshed, "the refreshed row exists");
  eq(refreshed.bytes, 200, "the retrieval evidence was refreshed");
  const decisions = await rawDb.sceneMediaDecision.count({ where: { videoId: fx.videoId } });
  eq(decisions, 2, "the decision history GROWS (append-only)");
});

await test("THE REPLACEMENT RECORD: the new decision carries why the prior clip left", async () => {
  const fx = await makeOrg();
  await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ providerId: "clip-a" }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
    })
  );
  await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ providerId: "clip-b" }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
      replacementReason: "re-search replaced the prior clip",
    })
  );
  const rows = await rawDb.sceneMediaDecision.findMany({
    where: { videoId: fx.videoId },
    orderBy: { createdAt: "asc" },
  });
  eq(rows.length, 2, "two decisions — the history");
  eq(rows[1].replacementReason, "re-search replaced the prior clip", "the reason recorded");
  ok(rows[1].assetId !== rows[0].assetId, "the replaced asset differs");
});

await test("THE LEGACY FALLBACK: a ref without a providerId keys on the storage key", async () => {
  const fx = await makeOrg();
  const first = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 3,
      ref: mkRef({ providerId: undefined } as Partial<StockRef> as StockRef),
      storageKey: `${fx.videoId}/stock-03.mp4`,
    })
  );
  ok(first, "recorded");
  const second = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 3,
      ref: mkRef({ providerId: undefined } as Partial<StockRef> as StockRef),
      storageKey: `${fx.videoId}/stock-03.mp4`,
    })
  );
  eq(second, first, "the storage-key identity dedupes legacy refs too");
  const assets = await rawDb.mediaAsset.count({ where: { videoId: fx.videoId } });
  eq(assets, 1, "one row");
});

await test("THE STATE MACHINE: rights review flips with actor + timestamp; garbage is refused", async () => {
  const fx = await makeOrg();
  const assetId = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ providerId: "rights-1" }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
    })
  );
  ok(assetId, "asset recorded");
  const before = await rawDb.mediaAsset.findUnique({ where: { id: assetId } });
  ok(before, "row exists");
  eq(before.rightsStatus, "unreviewed", "starts unreviewed");
  const flipped = await withCtx(asTenant(fx.organizationId), () =>
    reviewMediaAssetRights({
      assetId: assetId as string,
      organizationId: fx.organizationId,
      rightsStatus: "provider-licensed",
      reviewedBy: "reviewer-1",
    })
  );
  eq(flipped, true, "the flip succeeded");
  const after = await rawDb.mediaAsset.findUnique({ where: { id: assetId } });
  ok(after, "row exists");
  eq(after.rightsStatus, "provider-licensed", "the state moved");
  eq(after.rightsReviewedBy, "reviewer-1", "the actor recorded");
  ok(after.rightsReviewedAt != null, "the timestamp recorded");
  const refused = await withCtx(asTenant(fx.organizationId), () =>
    reviewMediaAssetRights({
      assetId: assetId as string,
      organizationId: fx.organizationId,
      rightsStatus: "totally-fine-trust-me" as (typeof MEDIA_RIGHTS_STATUSES)[number],
      reviewedBy: "reviewer-1",
    })
  );
  eq(refused, false, "an unknown status is refused");
  const unchanged = await rawDb.mediaAsset.findUnique({ where: { id: assetId } });
  ok(unchanged, "row exists");
  eq(unchanged.rightsStatus, "provider-licensed", "nothing written");
});

await test("THE COMPOSITE LAW: a cross-tenant decision row is unrepresentable", async () => {
  const fx = await makeOrg();
  const assetId = await withCtx(asTenant(fx.organizationId), () =>
    recordStockAssetAndDecision({
      organizationId: fx.organizationId,
      videoId: fx.videoId,
      sceneIndex: 1,
      ref: mkRef({ providerId: "tenancy-1" }),
      storageKey: `${fx.videoId}/stock-01.mp4`,
    })
  );
  const foreignOrg = await rawDb.organization.create({
    data: { name: `ML foreign ${MARK}`, slug: `ml-foreign-${MARK}` },
  });
  CLEANUP_ORG_IDS.push(foreignOrg.id);
  let rejected = false;
  try {
    await rawDb.sceneMediaDecision.create({
      data: {
        organizationId: foreignOrg.id, // a DIFFERENT org…
        videoId: fx.videoId,
        sceneIndex: 1,
        assetId: assetId as string, // …pointing at another org's asset
      },
    });
  } catch (err) {
    rejected = String((err as Error).message).includes("Foreign key constraint");
  }
  ok(rejected, "the DATABASE rejected the composite mismatch (P2003)");
});

await test("THE REGISTRATION: both ledger models are tenant-guarded", () => {
  ok(ORG_SCOPED_MODELS.has("mediaasset"), "mediaAsset is org-scoped");
  ok(ORG_SCOPED_MODELS.has("scenemediadecision"), "sceneMediaDecision is org-scoped");
});

await test("THE REPLAY LAW: the migration ships every artifact inside IF NOT EXISTS", () => {
  const sql = fs.readFileSync(
    "prisma/migrations/20261202120000_media_rights_ledger/migration.sql",
    "utf8"
  );
  ok(!/\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/im.test(sql), "every CREATE TABLE is IF NOT EXISTS");
  ok(!/\bCREATE\s+(UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS)/im.test(sql), "every CREATE INDEX is IF NOT EXISTS");
  ok(!/\bALTER\s+TABLE\b/im.test(sql), "no ALTER TABLE (FKs ship inline — nothing non-replayable)");
  ok(sql.includes('"SceneMediaDecision_assetId_organizationId_fkey"'), "the composite FK is present");
});

// --- teardown ---------------------------------------------------------------

try {
  for (const id of CLEANUP_ORG_IDS) await rawDb.organization.delete({ where: { id } }).catch(() => {});
  const remaining = await rawDb.mediaAsset.count({ where: { organizationId: { in: CLEANUP_ORG_IDS } } });
  eq(remaining, 0, "THE CASCADE: the org delete removed every ledger row");
} finally {
  await rawDb.$disconnect();
}

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
