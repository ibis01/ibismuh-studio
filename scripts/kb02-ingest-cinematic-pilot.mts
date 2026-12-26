// One-time operator command for the 24-image KB-02 pilot.
// It admits only the checked-in CC0/Public-Domain manifest, stores originals
// and thumbnails through the existing storage adapter, and writes org-scoped
// MediaAsset rows with videoId=NULL so every authorized project in that org
// can reuse the same catalog. It never downloads or calls a paid provider.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { db } from "../src/lib/ibismuh/tenant-db";
import * as storage from "../src/lib/ibismuh/storage";

type ManifestRow = {
  id: string; script: string; sourceFile: string; sourcePage: string; license: "CC0-1.0" | "PDM-1.0"; attribution: string;
  subject: string[]; action: string[]; location: string; era: string; style: string; focalRegion: "left" | "center" | "right" | "top" | "bottom";
};
type Manifest = { assets: ManifestRow[] };

const org = process.env.KB02_PILOT_ORG_ID;
if (!org) throw new Error("KB02_PILOT_ORG_ID is required; refusing an unscoped catalog write");
const manifest = JSON.parse(await fs.readFile(path.join(process.cwd(), "docs/quality/kb02/cinematic-pilot-manifest.json"), "utf8")) as Manifest;
const root = "story-library/kb02";
const licenseUrl = "https://creativecommons.org/publicdomain/zero/1.0/";

for (const row of manifest.assets) {
  if (row.license !== "CC0-1.0" && row.license !== "PDM-1.0") throw new Error(`${row.id}: unapproved license`);
  const source = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(row.sourceFile)}?width=1600`;
  const response = await fetch(source, { headers: { "User-Agent": "IbismuhStudio-KB02/1.0 (rights-cleared pilot)" } });
  if (!response.ok) throw new Error(`${row.id}: source download failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const image = sharp(bytes, { failOn: "error" });
  const meta = await image.metadata();
  if (!meta.width || !meta.height || !meta.format) throw new Error(`${row.id}: invalid image metadata`);
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const key = `${root}/${row.id}.${meta.format === "png" ? "png" : "jpg"}`;
  const thumbKey = `${root}/${row.id}.thumb.jpg`;
  const thumb = await image.resize({ width: 480, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
  await storage.put(key, bytes, { system: true });
  await storage.put(thumbKey, thumb, { system: true });
  const requestJson = JSON.stringify({ source: "Wikimedia Commons", script: row.script, subject: row.subject, action: row.action, location: row.location, era: row.era, style: row.style, focalRegion: row.focalRegion, thumbnailKey: thumbKey, rightsEvidence: row.sourcePage });
  const existing = await db.mediaAsset.findFirst({ where: { organizationId: org, videoId: null, provider: "wikimedia", providerAssetId: row.id }, select: { id: true } });
  const data = { organizationId: org, videoId: null, sceneId: null, sceneIndex: null, kind: "image", sourceKind: "stock", provider: "wikimedia", providerAssetId: row.id, sourcePageUrl: row.sourcePage, storageKey: key, contentHash: checksum, bytes: bytes.length, width: meta.width, height: meta.height, licenseLabel: row.license, licenseUrl: row.license === "CC0-1.0" ? licenseUrl : row.sourcePage, attributionRequired: false, attributionText: row.attribution, rightsStatus: "approved", verificationStatus: "pass", verificationJson: JSON.stringify({ sourcePage: row.sourcePage, contentType: meta.format, thumbnailKey: thumbKey }), requestJson };
  if (existing) await db.mediaAsset.update({ where: { id: existing.id }, data });
  else await db.mediaAsset.create({ data });
  console.log(`${row.id}: ${meta.width}x${meta.height} ${bytes.length} bytes -> ${key}`);
}
console.log(`KB-02 cinematic pilot: ${manifest.assets.length} org-scoped assets admitted`);
