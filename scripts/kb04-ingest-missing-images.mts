// KB-04 operator command: import the genuinely missing, rights-cleared images
// the five-minute benchmark story needs, into the SAME shared tenant catalog
// the KB-02 pilot built (org-scoped MediaAsset rows with videoId=NULL, the
// storage adapter, live Wikimedia revalidation, fail-closed on any row whose
// current metadata is not CC0/Public-Domain with creator + source evidence).
// It never downloads from a paid provider and never calls one.
//
// Run: KB04_IMPORT_ORG_ID=<orgId> node --import tsx scripts/kb04-ingest-missing-images.mts
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { db } from "../src/lib/ibismuh/tenant-db";
import * as storage from "../src/lib/ibismuh/storage";

type ManifestRow = {
  id: string; script: string; sourceFile: string; sourcePage: string; license: "CC0-1.0" | "PDM-1.0"; attribution: string;
  subject: string[]; action: string[]; location: string; era: string; style: string; focalRegion: "left" | "center" | "right" | "top" | "bottom";
  reason?: string;
};
type Manifest = { assets: ManifestRow[] };

const org = process.env.KB04_IMPORT_ORG_ID;
if (!org) throw new Error("KB04_IMPORT_ORG_ID is required; refusing an unscoped catalog write");
const manifest = JSON.parse(await fs.readFile(path.join(process.cwd(), "docs/quality/kb04/kb04-import-manifest.json"), "utf8")) as Manifest;
const root = "story-library/kb04";
const licenseUrl = "https://creativecommons.org/publicdomain/zero/1.0/";

async function currentCommonsMetadata(file: string): Promise<({ width: number; height: number; url: string; license: string; artist: string; source: string } | null)> {
  const query = new URL("https://commons.wikimedia.org/w/api.php");
  query.searchParams.set("action", "query"); query.searchParams.set("format", "json");
  query.searchParams.set("prop", "imageinfo"); query.searchParams.set("iiprop", "url|size|mime|extmetadata");
  query.searchParams.set("titles", `File:${file}`); query.searchParams.set("origin", "*");
  const response = await fetch(query, { headers: { "User-Agent": "IbismuhStudio-KB04/1.0 (five-minute production benchmark; https://github.com/ibis01/ibismuh-studio)" } });
  if (!response.ok) throw new Error(`${file}: Wikimedia metadata failed (${response.status})`);
  const json = await response.json() as { query?: { pages?: Record<string, { imageinfo?: Array<{ url?: string; width?: number; height?: number; mime?: string; extmetadata?: Record<string, { value?: string }> }> }> } };
  const page = Object.values(json.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!info?.url || !info.width || !info.height) throw new Error(`${file}: Wikimedia metadata is incomplete`);
  const license = (info.extmetadata?.LicenseShortName?.value ?? "").toLowerCase();
  const artist = (info.extmetadata?.Artist?.value ?? info.extmetadata?.Credit?.value ?? "").trim();
  const source = (info.extmetadata?.Source?.value ?? info.url).trim();
  const allowed = license.includes("cc0") || license.includes("public domain") || license.includes("pdm");
  if (!allowed || !artist || !source) return null;
  return { ...info, license, artist, source };
}

let admitted = 0;
for (const row of manifest.assets) {
  if (row.license !== "CC0-1.0" && row.license !== "PDM-1.0") throw new Error(`${row.id}: unapproved license`);
  let current: Awaited<ReturnType<typeof currentCommonsMetadata>>;
  try { current = await currentCommonsMetadata(row.sourceFile); } catch (error) { console.error(`${row.id}: rejected — ${error instanceof Error ? error.message : String(error)}`); continue; }
  if (!current) { console.error(`${row.id}: rejected — current Wikimedia metadata lacks CC0/public-domain plus creator/source evidence`); continue; }
  const source = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(row.sourceFile)}?width=1600`;
  const response = await fetch(source, { headers: { "User-Agent": "IbismuhStudio-KB04/1.0 (five-minute production benchmark; https://github.com/ibis01/ibismuh-studio)" } });
  if (!response.ok) { console.error(`${row.id}: rejected — source download failed (${response.status})`); continue; }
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
  if (current.width !== meta.width || current.height !== meta.height) console.warn(`${row.id}: downloaded derivative is ${meta.width}x${meta.height}; source metadata is ${current.width}x${current.height}`);
  const requestJson = JSON.stringify({ source: "Wikimedia Commons", script: row.script, subject: row.subject, action: row.action, location: row.location, era: row.era, style: row.style, focalRegion: row.focalRegion, thumbnailKey: thumbKey, rightsEvidence: row.sourcePage, creator: current.artist, currentSource: current.source, faceStatus: "none", metadataLicense: current.license, importReason: row.reason });
  const existing = await db.mediaAsset.findFirst({ where: { organizationId: org, videoId: null, provider: "wikimedia", providerAssetId: row.id }, select: { id: true } });
  const data = { organizationId: org, videoId: null, sceneId: null, sceneIndex: null, kind: "image", sourceKind: "stock", provider: "wikimedia", providerAssetId: row.id, sourcePageUrl: row.sourcePage, storageKey: key, contentHash: checksum, bytes: bytes.length, width: meta.width, height: meta.height, licenseLabel: row.license, licenseUrl: row.license === "CC0-1.0" ? licenseUrl : row.sourcePage, attributionRequired: false, attributionText: `${row.attribution}; Wikimedia creator: ${current.artist}`, rightsStatus: "approved", verificationStatus: "pass", verificationJson: JSON.stringify({ sourcePage: row.sourcePage, currentSource: current.source, creator: current.artist, contentType: meta.format, thumbnailKey: thumbKey, checksum }), requestJson };
  if (existing) await db.mediaAsset.update({ where: { id: existing.id }, data });
  else await db.mediaAsset.create({ data });
  admitted += 1;
  console.log(`${row.id}: ${meta.width}x${meta.height} ${bytes.length} bytes -> ${key} (sha256 ${checksum.slice(0, 12)}…)`);
}
console.log(`KB-04 missing-image import: ${admitted}/${manifest.assets.length} org-scoped assets admitted into the shared catalog`);
