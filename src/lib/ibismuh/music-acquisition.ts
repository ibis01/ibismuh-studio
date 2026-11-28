// Music Director V2.1 — the CONTROLLED ACQUISITION pipeline.
//
// THE LAW (V2.1 §acquisition 10-step + §free-sources):
//   An authorized mechanism downloads the asset; the SOURCE, the IDENTITY,
//   the LICENSE and the MEDIA are each verified in order; the provenance is
//   retained in full; the storage/quota walls are reused (never bypassed);
//   the ingest is idempotent (no double download, no double asset, no
//   double billing — the free path is $0 forever). Crawling/scraping is
//   structurally excluded: every channel here rides an OFFICIAL API only.
//
// CHANNEL REGISTRY (from the Phase 0/V2.1 addendum research, evidence =
// primary-source fetches on 2026-11-28):
//   commons       ACTIVE   — Wikimedia Commons MediaWiki API, verified live:
//                            per-asset machine-readable license metadata at
//                            acquisition time (LicenseShortName/Url/UsageTerms),
//                            the hosting policy requires a free license that
//                            specifically allows commercial use.
//   openverse     BLOCKED  — official API verified live, but the ToS clauses
//                            (caching/attribution display/redistribution)
//                            were not verifiable from the research environment;
//                            activation fails closed until a clause review lands.
//   incompetech / ccMixter / fma        MANUAL-ONLY — no API; platform staff
//                            may curate individual tracks with per-track
//                            evidence (Category C by hand), never automated.
//   pixabay / mixkit                     BLOCKED — no authorized music API;
//                            automated acquisition is not permitted.
//   internet_archive                     BLOCKED — rights vary per item; only
//                            curated verified-PD sub-collections could ever
//                            qualify, none certified yet.
//
// Every non-active channel refuses by name — a caller never discovers the
// refusal by silence.

import { db } from "./tenant-db";
import { log } from "./log";
import type { MusicTrack } from "@prisma/client";
import { ingestUploadedTrack, MAX_TRACK_BYTES, type UploadTrackMeta } from "./music";
import { enforceAudioMagicBytes } from "./upload-limits";

const acqLog = log.child({ mod: "music-acquisition" });

// ---------- the channel registry ----------

export type ChannelStatus = "active" | "blocked" | "manual_only";

export interface AcquisitionChannel {
  id: string;
  label: string;
  status: ChannelStatus;
  /** The honest reason a non-active channel refuses (shown in the UI). */
  blockedReason?: string;
  /** What the channel's license evidence looks like when acquired. */
  licenseShape: string;
}

export const ACQUISITION_CHANNELS: Record<string, AcquisitionChannel> = {
  commons: {
    id: "commons",
    label: "Wikimedia Commons",
    status: "active",
    licenseShape: "per-asset machine-readable (CC0 / CC BY / CC BY-SA / PD — NC and ND refused at the gate)",
  },
  openverse: {
    id: "openverse",
    label: "Openverse",
    status: "blocked",
    blockedReason: "the official API was verified live, but the ToS clauses (caching, attribution display, redistribution) have not been reviewed — activation fails closed until they are",
    licenseShape: "per-asset (NC-filterable via API params)",
  },
  incompetech: {
    id: "incompetech",
    label: "Incompetech",
    status: "manual_only",
    blockedReason: "no API — platform staff may curate individual tracks (CC BY, attribution mandatory) with per-track evidence; site downloads are never automated",
    licenseShape: "CC BY 4.0 with mandatory verbatim credit",
  },
  ccmixter: {
    id: "ccmixter",
    label: "ccMixter (dig)",
    status: "manual_only",
    blockedReason: "no API — per-track license pool verification is a manual curation task",
    licenseShape: "per-track license pool, attribution mandatory",
  },
  fma: {
    id: "fma",
    label: "Free Music Archive",
    status: "manual_only",
    blockedReason: "the API is retired (404) — per-track license verification would be manual",
    licenseShape: "CC-licensed catalog, Tribe of Noise",
  },
  pixabay: {
    id: "pixabay",
    label: "Pixabay Music",
    status: "blocked",
    blockedReason: "no authorized music API exists (the official API covers images/videos only) — automated acquisition is not permitted",
    licenseShape: "Content License (text not verifiable from the research environment)",
  },
  mixkit: {
    id: "mixkit",
    label: "Mixkit",
    status: "blocked",
    blockedReason: "no public API and the license clause text is JS-modal-loaded — nothing to automate against",
    licenseShape: "Stock Music Free License (Envato)",
  },
  internet_archive: {
    id: "internet_archive",
    label: "Internet Archive",
    status: "blocked",
    blockedReason: "rights vary per item — only curated verified-PD sub-collections could qualify and none are certified",
    licenseShape: "per-item",
  },
};

export function channelOrThrow(channelId: string): AcquisitionChannel {
  const channel = ACQUISITION_CHANNELS[channelId];
  if (!channel) throw new Error(`Unknown acquisition channel "${channelId}" — the known channels are: ${Object.keys(ACQUISITION_CHANNELS).join(", ")}`);
  if (channel.status !== "active") {
    throw new Error(
      `Channel "${channel.label}" is ${channel.status.toUpperCase()} — not activated: ${channel.blockedReason ?? "no authorized mechanism"}`
    );
  }
  return channel;
}

// ---------- Commons search (the recommendation surface) ----------

const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const COMMONS_UA = "IbismuhStudio-MusicDirector/1.0 (music acquisition via the official MediaWiki API; contact: platform@ibismuh.studio)";
const SEARCH_LIMIT_MAX = 24;

export interface CommonsCandidate {
  /** The stable file title (the canonical identity, e.g. "File:X.ogg"). */
  title: string;
  pageUrl: string;
  fileUrl: string | null;
  mime: string;
  sizeBytes: number | null;
  licenseShortName: string | null;
  licenseUrl: string | null;
  licenseCode: string | null;
  usageTerms: string | null;
  artist: string | null;
  attributionRequired: boolean;
  /** The gate's verdict for THIS asset (re-verified at acquisition time). */
  licenseAllowed: boolean;
  licenseRefusalReason: string | null;
  descriptionUrl: string | null;
}

/**
 * The LICENSE GATE — pure, unit-pinned. A license string/code is allowed
 * when it affirmatively names a free license that permits commercial use
 * and derivative works: CC0, CC BY (any version), CC BY-SA (any version),
 * Public domain. Anything containing NC or ND, or UNKNOWN, refuses —
 * the fail-closed direction (an unknown license is not a free license).
 */
export function licenseAllowed(
  licenseCode: string | null,
  licenseShortName: string | null,
  usageTerms: string | null
): { allowed: boolean; reason: string | null } {
  const hay = [licenseCode ?? "", licenseShortName ?? "", usageTerms ?? ""].join(" ").toLowerCase();
  if (!hay.trim()) return { allowed: false, reason: "no license metadata on the asset — an unknown license is not a free license" };
  if (/\bnc\b|noncommercial|non-commercial/.test(hay)) return { allowed: false, reason: "the license carries a NonCommercial clause (NC) — refused" };
  if (/\bnd\b|noderivatives|no-derivatives|noderivs/.test(hay)) return { allowed: false, reason: "the license carries a NoDerivatives clause (ND) — refused" };
  if (/cc0|cc-0|public domain|publicdomain|^pd[\s-]|cc by|cc-by|cc by-sa|cc-by-sa|attribution/.test(hay)) {
    return { allowed: true, reason: null };
  }
  return { allowed: false, reason: `unrecognized license ("${licenseShortName ?? licenseCode ?? "?"}") — the gate allows only CC0 / CC BY / CC BY-SA / Public domain` };
}

interface CommonsImageInfo {
  title: string;
  imageinfo?: {
    url?: string;
    descriptionurl?: string;
    mime?: string;
    size?: number;
    extmetadata?: Record<string, { value?: string }>;
  }[];
}

/** Strip the MediaWiki HTML out of an extmetadata value. */
const cleanMeta = (v: string | undefined): string | null => {
  if (!v) return null;
  return v.replace(/<[^>]*>/g, "").trim().slice(0, 300) || null;
};

/** Search Commons for freely-licensed AUDIO matching the query (official
 *  MediaWiki API, generator=search over the File namespace). Each candidate
 *  carries its machine-read license metadata + the gate's verdict — the
 *  search result IS the recommendation with evidence attached. */
export async function searchCommonsMusic(query: string, limit = 12): Promise<CommonsCandidate[]> {
  const capped = Math.max(1, Math.min(limit, SEARCH_LIMIT_MAX));
  const url = new URL(COMMONS_API);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", `${query.trim()} filetype:audio`);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", String(capped));
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|size|mime|extmetadata");

  const res = await fetch(url, { headers: { "User-Agent": COMMONS_UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Commons search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, CommonsImageInfo> } };
  const pages = Object.values(data.query?.pages ?? {});

  const candidates: CommonsCandidate[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = info.mime ?? "";
    if (!mime.startsWith("audio/")) continue;
    const meta = info.extmetadata ?? {};
    const licenseCode = cleanMeta(meta.License?.value);
    const licenseShortName = cleanMeta(meta.LicenseShortName?.value);
    const usageTerms = cleanMeta(meta.UsageTerms?.value);
    const gate = licenseAllowed(licenseCode, licenseShortName, usageTerms);
    const title = page.title;
    candidates.push({
      title,
      pageUrl: info.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
      fileUrl: info.url ?? null,
      mime,
      sizeBytes: info.size ?? null,
      licenseShortName,
      licenseUrl: cleanMeta(meta.LicenseUrl?.value),
      licenseCode,
      usageTerms,
      artist: cleanMeta(meta.Artist?.value),
      attributionRequired: /true/i.test(meta.AttributionRequired?.value ?? "") || /cc by(?!-0)|attribution/i.test(hayOf(licenseCode, licenseShortName)),
      licenseAllowed: gate.allowed,
      licenseRefusalReason: gate.reason,
      descriptionUrl: info.descriptionurl ?? null,
    });
  }
  return candidates.sort((a, b) => Number(b.licenseAllowed) - Number(a.licenseAllowed));
}

const hayOf = (code: string | null, short: string | null): string =>
  `${code ?? ""} ${short ?? ""}`.toLowerCase();

// ---------- the 10-step acquisition pipeline ----------

export interface AcquisitionReceipt {
  steps: { step: number; name: string; ok: boolean; detail: string }[];
  track: MusicTrackDTOish;
  costMicros: 0;
}

interface MusicTrackDTOish {
  id: string;
  name: string;
  category: string;
  licenseType: string;
}

/**
 * Acquire ONE Commons asset through the 10 steps, idempotently:
 *   1  authorization   — the channel registry's ACTIVE verdict (checked by the route)
 *   2  identity        — the stable file title + canonical page URL
 *   3  idempotency     — an org row with the same sourceUrl returns as-is
 *                        (no second download, no duplicate asset)
 *   4  license verify  — the gate re-runs on FRESH API metadata (never the
 *                        search page's cached copy)
 *   5  size admission  — the track byte ceiling, before any transfer
 *   6  download        — the API-provided direct URL only
 *   7  media verify    — magic bytes + the ffprobe audio wall (the ingest chain)
 *   8  anchor          — 48 kHz stereo FLAC at −16 LUFS (the house ingest chain)
 *   9  provenance      — source URL, asset title, license name/url/code,
 *                        artist, retrievedAt, sha256 fingerprint, $0 cost
 *   10 library ingest  — the quota/storage walls ride ingestUploadedTrack;
 *                        the row classifies C (channelVerified)
 */
export async function acquireCommonsAsset(input: {
  title: string;
  fileUrl?: string;
  orgId: string;
}): Promise<AcquisitionReceipt> {
  const steps: AcquisitionReceipt["steps"] = [];
  const mark = (step: number, name: string, ok: boolean, detail: string) => {
    steps.push({ step, name, ok, detail });
    if (!ok) throw new AcquisitionError(steps, detail);
  };

  // 2 — identity: resolve the asset's CURRENT metadata from the API.
  steps.push({ step: 2, name: "identity", ok: true, detail: `resolving "${input.title}" through the official MediaWiki API` });
  const info = await fetchCommonsAssetInfo(input.title);
  if (!info?.imageinfo?.[0]) {
    const detail = `the asset "${input.title}" does not resolve on Commons (renamed or deleted?)`;
    steps.push({ step: 2, name: "identity", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const meta0 = info.imageinfo[0];
  const pageUrl = meta0.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(input.title)}`;

  // 3 — idempotency: an org row for the same source page returns as-is.
  const existing = await db.musicTrack.findFirst({
    where: { organizationId: input.orgId, sourceUrl: pageUrl },
  });
  if (existing) {
    steps.push({ step: 3, name: "idempotency", ok: true, detail: `already in this org's library (track ${existing.id}) — no second download` });
    return { steps, track: dtoOf(existing), costMicros: 0 };
  }
  steps.push({ step: 3, name: "idempotency", ok: true, detail: "no existing row — proceeding" });

  // 4 — license verification on FRESH metadata.
  const meta = meta0.extmetadata ?? {};
  const licenseCode = cleanMeta(meta.License?.value);
  const licenseShortName = cleanMeta(meta.LicenseShortName?.value);
  const usageTerms = cleanMeta(meta.UsageTerms?.value);
  const gate = licenseAllowed(licenseCode, licenseShortName, usageTerms);
  mark(4, "license verify", gate.allowed, gate.allowed
    ? `verified: ${licenseShortName ?? licenseCode} (${licenseUrlOf(meta)})`
    : gate.reason ?? "license refused");

  // 5 — size admission BEFORE the transfer.
  const size = meta0.size ?? 0;
  if (size > MAX_TRACK_BYTES) {
    mark(5, "size admission", false, `the asset is ${(size / 1024 / 1024).toFixed(1)} MB — over the ${(MAX_TRACK_BYTES / 1024 / 1024).toFixed(0)} MB ceiling`);
  }
  mark(5, "size admission", true, `${(size / 1024 / 1024).toFixed(2)} MB admitted`);

  // 6 — download through the API-provided URL only.
  const fileUrl = meta0.url;
  if (!fileUrl) {
    const detail = "the API returned no direct file URL — nothing to download";
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const res = await fetch(fileUrl, { headers: { "User-Agent": COMMONS_UA }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    const detail = `the download failed: HTTP ${res.status}`;
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  mark(6, "download", true, `${(buffer.length / 1024 / 1024).toFixed(2)} MB fetched from the API-provided URL`);

  // 7 — media verification (the container gate; the ffprobe wall rides the
  // ingest chain below and refuses a non-audio file before the row exists).
  try {
    enforceAudioMagicBytes(buffer, "The acquired audio");
    steps.push({ step: 7, name: "media verify", ok: true, detail: `container magic bytes verified (${buffer.length} bytes)` });
  } catch (err) {
    steps.push({ step: 7, name: "media verify", ok: false, detail: err instanceof Error ? err.message : "refused" });
    throw new AcquisitionError(steps, "the downloaded bytes are not a recognized audio container");
  }

  // 8+9+10 — the house ingest chain: anchor, provenance, quota/storage walls,
  // the C-classified row. provenanceJson carries the FULL record.
  const artist = cleanMeta(meta.Artist?.value);
  const attributionRequired = /true/i.test(meta.AttributionRequired?.value ?? "") || /cc by(?!-0)/i.test(hayOf(licenseCode, licenseShortName));
  const licenseName = licenseShortName ?? licenseCode ?? "Free license (verified)";
  const attributionText = attributionRequired
    ? `${artist ?? input.title} — ${licenseName}, via Wikimedia Commons (${pageUrl})`
    : undefined;
  const meta01: UploadTrackMeta = {
    name: input.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "").slice(0, 80) || "Commons track",
    moods: "",
    licenseType: licenseName,
    sourceUrl: pageUrl,
    commercialUse: true, // the gate already proved commercial use; the classifier still decides the category
    attributionRequired,
    attributionText,
    licenseEvidence: licenseUrlOf(meta) || pageUrl,
    licenseUrl: licenseUrlOf(meta) ?? undefined,
    licenseVersion: versionOf(licenseName) ?? undefined,
    contentIdNotes: `Acquired via the Wikimedia Commons API — per-asset license metadata verified at acquisition (${new Date().toISOString()}).`,
  };
  let track: MusicTrack;
  try {
    track = await ingestUploadedTrack(buffer, meta01, {
      channelVerified: true,
      sourceProvider: "commons",
      provenanceExtra: {
        channel: "commons",
        assetTitle: input.title,
        assetPageUrl: pageUrl,
        fileUrl,
        licenseCode,
        licenseShortName,
        licenseUrl: licenseUrlOf(meta),
        usageTerms,
        artist,
        attributionRequired,
        retrievedAt: new Date().toISOString(),
        acquiredBytes: buffer.length,
        costMicros: 0,
        acquisition: "controlled pipeline (10-step receipt retained by the caller)",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    steps.push({ step: 8, name: "anchor + ingest", ok: false, detail: message });
    throw new AcquisitionError(steps, `the ingest chain refused the asset: ${message}`);
  }
  steps.push({ step: 8, name: "anchor", ok: true, detail: "transcoded to 48 kHz stereo FLAC anchored at −16 LUFS (the house ingest chain)" });
  steps.push({ step: 9, name: "provenance", ok: true, detail: `source URL, asset title, license metadata, artist, retrievedAt, sha256 fingerprint retained on the row` });
  steps.push({ step: 10, name: "library ingest", ok: true, detail: `track ${track.id} ingested through the quota/storage walls — cost $0` });

  acqLog.info("commons acquisition completed", { title: input.title, trackId: track.id, bytes: buffer.length });
  return { steps, track: dtoOf(track), costMicros: 0 };
}

export class AcquisitionError extends Error {
  constructor(public readonly steps: AcquisitionReceipt["steps"], message: string) {
    super(message);
    this.name = "AcquisitionError";
  }
}

// ---------- Commons API helpers ----------

async function fetchCommonsAssetInfo(title: string): Promise<CommonsImageInfo | null> {
  const url = new URL(COMMONS_API);
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("titles", title);
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|size|mime|extmetadata");
  const res = await fetch(url, { headers: { "User-Agent": COMMONS_UA }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Commons metadata fetch failed: HTTP ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, CommonsImageInfo> } };
  const pages = Object.values(data.query?.pages ?? {});
  return pages[0] ?? null;
}

const licenseUrlOf = (meta: Record<string, { value?: string }>): string | null => cleanMeta(meta.LicenseUrl?.value);

/** Pin the license VERSION when the name carries one ("CC BY-SA 4.0" → "4.0"). */
export function versionOf(licenseName: string): string | null {
  const m = /\b(\d+\.\d+)\b/.exec(licenseName);
  return m ? m[1] : null;
}

function dtoOf(t: MusicTrack): MusicTrackDTOish {
  return { id: t.id, name: t.name, category: t.licenseCategory, licenseType: t.licenseType };
}
