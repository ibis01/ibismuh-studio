#!/usr/bin/env node
/**
 * S189 — the media-ledger BACKFILL: walk every video's Scene.stock /
 * Scene.stockImage refs (the pre-ledger acquisitions) and admit each into
 * the MediaAsset ledger, so the review's Phase-2 question is answerable for
 * EXISTING projects too: who supplied it, where it came from, which license
 * record applies, which bytes were stored, which scene consumes it.
 *
 * Honest provenance: backfilled rows carry provenanceJson.origin = "backfill"
 * and contentHash only when the stored bytes could be read and hashed —
 * missing objects hash to null and are recorded as such, never guessed.
 * providerAssetId comes from the ref's providerId when present, else a
 * best-effort parse of the source page URL (recorded as such in provenance).
 *
 * Idempotent: rows that already exist are left untouched (createOnly), so
 * the script can be re-run after interruptions. The acquisition path
 * (stock.ts / stock-image.ts) admits record-first from this wave on — the
 * backfill only covers history.
 *
 * Run: node --import tsx scripts/backfill-media-ledger.mts
 */
import { createHash } from "node:crypto";
import { db } from "../src/lib/ibismuh/tenant-db";
import * as storage from "../src/lib/ibismuh/storage";
import { admitStockAsset, parseProviderIdFromPageUrl } from "../src/lib/ibismuh/media-ledger";
import { parseScenes } from "../src/lib/ibismuh/story";
import type { Scene } from "../src/lib/ibismuh/types";

let videos = 0;
let admitted = 0;
let skippedExisting = 0;
let missingBytes = 0;
let failed = 0;

async function hashStoredBytes(key: string): Promise<{ bytes: number; sha256: string } | null> {
  try {
    if (!(await storage.exists(key))) return null;
    const buf = await storage.get(key);
    return { bytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex") };
  } catch {
    return null;
  }
}

async function main() {
  const all = await db.video.findMany({
    select: { id: true, organizationId: true, scenes: true, format: true },
    orderBy: { createdAt: "desc" },
  });
  console.log(`backfill: scanning ${all.length} videos`);

  for (const video of all) {
    if (video.format !== "story" || !video.scenes) continue;
    let scenes: Scene[] = [];
    try {
      scenes = parseScenes(video.scenes);
    } catch {
      continue;
    }
    videos++;

    for (const scene of scenes) {
      const refs: { kind: "video" | "image"; ref: NonNullable<Scene["stock"]> | NonNullable<Scene["stockImage"]> }[] = [];
      if (scene.stock) refs.push({ kind: "video", ref: scene.stock });
      if (scene.stockImage) refs.push({ kind: "image", ref: scene.stockImage });

      for (const { kind, ref } of refs) {
        const storageKey = `${video.id}/${ref.file}`;
        // Idempotence: a row that already stands (acquisition-era or a
        // previous backfill pass) is left untouched.
        const existing = await db.mediaAsset.findUnique({
          where: {
            organizationId_videoId_storageKey: {
              organizationId: video.organizationId,
              videoId: video.id,
              storageKey,
            },
          },
          select: { id: true },
        });
        if (existing) {
          skippedExisting++;
          continue;
        }
        const bytes = await hashStoredBytes(storageKey);
        if (!bytes) missingBytes++;

        const id = await admitStockAsset({
          organizationId: video.organizationId,
          videoId: video.id,
          sceneId: scene.id,
          sceneIndex: scene.index,
          kind,
          provider: ref.source,
          providerAssetId: ref.providerId ?? parseProviderIdFromPageUrl(ref.pageUrl ?? "") ?? "",
          sourcePageUrl: ref.pageUrl ?? "",
          storageKey,
          bytes: bytes?.bytes ?? null,
          sha256: bytes?.sha256 ?? null,
          width: ref.width ?? null,
          height: ref.height ?? null,
          durationSec: kind === "video" ? (ref as { durationSec?: number }).durationSec ?? null : null,
          queryUsed: ref.query ?? "",
          matchedQueries: [ref.query ?? ""].filter(Boolean),
          authorName: null,
          attributionText: ref.credit ?? null,
          verification: ref.verification
            ? { verdict: ref.verification.verdict === "pass" ? "pass" : "unverified", record: ref.verification }
            : null,
          origin: "backfill",
          userId: null,
          createOnly: true,
        });
        if (id) admitted++;
        else failed++;
      }
    }
  }

  console.log(
    `backfill done: ${videos} story videos scanned · ${admitted} rows admitted · ` +
      `${skippedExisting} already present (left untouched) · ${missingBytes} refs with unreadable/missing bytes (admitted with contentHash null) · ${failed} failures`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("backfill crashed:", err);
    process.exit(1);
  });
