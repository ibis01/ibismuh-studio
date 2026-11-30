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
//   openverse     ACTIVE   — official API verified live; the ToS clause review
//                            LANDED 2026-11-29 (docs.openverse.org/terms_of_service.html,
//                            full text fetched and reviewed): official-API-only use
//                            respecting rate limits is permitted (§2), attribution
//                            for CC BY/BY-SA works is mandatory and is kept on the
//                            row (§2/§3), and the "made using Openverse — not
//                            endorsed or certified" notice ships in the panel and
//                            the provenance (§4). NC/ND never even reach the gate:
//                            they are filtered at the API and refused at the gate.
//                            Optional free API key raises the anonymous caps.
//   incompetech / fma        MANUAL-ONLY — no API (and fma's API is retired);
//                            platform staff may curate individual tracks with
//                            per-track evidence (Category C by hand), never automated.
//   pixabay / mixkit                     BLOCKED — no authorized music API;
//                            automated acquisition is not permitted.
//   internet_archive                     BLOCKED — rights vary per item; only
//                            curated verified-PD sub-collections could ever
//                            qualify, none certified yet (a curation/legal task,
//                            not an engineering one).
//   ccmixter     ACTIVE   — the official query API (ccmixter.org/api/query) was
//                            verified live 2026-11-29: every record carries a
//                            machine-readable license_url + license_name, the
//                            per-track sha1, the direct download_url and sizes.
//                            The lic=by query param filters the attribution pool
//                            at the source; the shared gate still re-verifies
//                            every record on FRESH metadata at acquisition
//                            (NC variants and unrecognized pools refuse). The
//                            old registry reason "no API" was wrong — corrected
//                            with primary-source evidence.
//
// Every non-active channel refuses by name — a caller never discovers the
// refusal by silence.

import { db } from "./tenant-db";
import { log } from "./log";
import type { MusicTrack } from "@prisma/client";
import { ingestUploadedTrack, MAX_TRACK_BYTES, type UploadTrackMeta } from "./music";
import { enforceAudioMagicBytes } from "./upload-limits";
import { getUserSetting } from "./settings";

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
    status: "active",
    licenseShape: "per-asset machine-readable (cc0 / pdm / by / by-sa only — nc and nd filtered at the API, re-refused at the gate)",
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
    status: "active",
    licenseShape: "per-track machine-readable license_url + license_name (the lic=by pool filter; NC and unrecognized pools re-refused at the gate on fresh metadata)",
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
 *  search result IS the recommendation with evidence attached.
 *
 *  THE RELAXATION LADDER (2026-11-30, measured): Commons AND-combines the
 *  query's terms over a small audio corpus, so natural multi-word queries
 *  return ZERO pages ("calm ambient piano filetype:audio" → 0; "calm piano"
 *  → 12; "ambient music" → 12 — live-probed). A zero-result first search is
 *  exactly what reads as "the free-music provider is broken". The ladder
 *  retries the significant-term prefix (drop the last term, ≤ 3 total
 *  attempts), stops at the first non-empty page set, and reports the query
 *  that actually produced the results (`relaxedQuery`) so the surface stays
 *  honest about what was searched. Deterministic — no synonym rewriting, no
 *  cross-channel fan-out, no padding from unrelated queries. */
export interface CommonsSearchResult {
  candidates: CommonsCandidate[];
  /** The query that produced the returned pages (null = the user's exact query). */
  relaxedQuery: string | null;
}

/**
 * The relaxation steps for one query, pure and unit-pinned: the full query
 * first, then the significant-term prefixes (words ≥ 3 chars are the
 * significant ones; stop words ride along on the first step only).
 * A 1-word query is already terminal (no ladder).
 */
export function relaxQuerySteps(query: string, maxSteps = 3): string[] {
  const q = query.trim().replace(/\s+/g, " ");
  if (!q) return [];
  const words = q.split(/\s+/);
  const steps = [q];
  let current = words;
  while (steps.length < maxSteps && current.length > 1) {
    current = current.slice(0, -1);
    const step = current.join(" ").trim();
    if (step) steps.push(step);
  }
  return steps;
}

export async function searchCommonsMusic(
  query: string,
  limit = 12
): Promise<CommonsSearchResult> {
  const capped = Math.max(1, Math.min(limit, SEARCH_LIMIT_MAX));
  const steps = relaxQuerySteps(query);

  for (const [stepIdx, step] of steps.entries()) {
    const url = new URL(COMMONS_API);
    url.searchParams.set("action", "query");
    url.searchParams.set("format", "json");
    url.searchParams.set("generator", "search");
    url.searchParams.set("gsrsearch", `${step} filetype:audio`);
    url.searchParams.set("gsrnamespace", "6");
    url.searchParams.set("gsrlimit", String(capped));
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|size|mime|extmetadata");

    const res = await fetch(url, { headers: { "User-Agent": COMMONS_UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Commons search failed: HTTP ${res.status}`);
    const data = (await res.json()) as { query?: { pages?: Record<string, CommonsImageInfo> } };
    const pages = Object.values(data.query?.pages ?? {});
    if (pages.length > 0) {
      return {
        candidates: candidatesFromPages(data.query?.pages ?? {}),
        relaxedQuery: stepIdx === 0 ? null : step,
      };
    }
  }
  // Every ladder step came back empty — report the user's own query as the
  // searched one (a relaxed query that produced nothing is not evidence).
  return { candidates: [], relaxedQuery: null };
}

function candidatesFromPages(pages: Record<string, CommonsImageInfo>): CommonsCandidate[] {
  const candidates: CommonsCandidate[] = [];
  for (const page of Object.values(pages)) {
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

// ---------- Openverse channel (activated 2026-11-29 — ToS review landed) ----------
//
// The obligations that came with the activation, each wired somewhere concrete:
//   §2 rate limits / registration — every request honors the anonymous caps and
//     an optional free API key (env IBISMUH_STUDIO_OPENVERSE_KEY or the
//     user setting "music.openverse.key") is sent as a Bearer token.
//   §2 no scraping — the OFFICIAL /v1/audio/ API only; a real User-Agent.
//   §2 attribution for CC works — CC BY / CC BY-SA rows carry
//     attributionRequired + a verbatim attributionText (same as Commons).
//   §4 trademark — "made using Openverse; not endorsed or certified by
//     Openverse" ships in the provenance notes and in the panel notice.

const OPENVERSE_API = "https://api.openverse.org/v1";
const OPENVERSE_UA = "IbismuhStudio-MusicDirector/1.0 (music acquisition via the official Openverse API; contact: platform@ibismuh.studio)";
// NC/ND never enter the pipeline: they are filtered at the API itself.
const OPENVERSE_LICENSE_FILTER = "cc0,pdm,by,by-sa";

/** Openverse license code → the human name the row + receipts carry. */
export function openverseLicenseName(code: string, version: string | null): string {
  switch (code) {
    case "cc0": return "CC0 1.0 Universal";
    case "pdm": return "Public Domain Mark 1.0";
    case "by": return version ? `CC BY ${version}` : "CC BY";
    case "by-sa": return version ? `CC BY-SA ${version}` : "CC BY-SA";
    default: return code;
  }
}

interface OpenverseAudioDetail {
  id: string;
  title?: string;
  foreign_landing_url?: string;
  url?: string;
  license?: string;
  license_version?: string | null;
  license_url?: string | null;
  creator?: string | null;
  filesize?: number | null;
  filetype?: string | null;
  duration?: number | null;
  provider?: string | null;
  source?: string | null;
}

export interface OpenverseCandidate {
  /** The Openverse UUID — the stable identity the acquire step re-resolves. */
  assetId: string;
  title: string;
  pageUrl: string;
  fileUrl: string | null;
  mime: string | null;
  sizeBytes: number | null;
  licenseShortName: string | null;
  licenseUrl: string | null;
  licenseCode: string | null;
  artist: string | null;
  attributionRequired: boolean;
  licenseAllowed: boolean;
  licenseRefusalReason: string | null;
  descriptionUrl: string | null;
}

/** The optional Bearer token (ToS §2 "registration requirements"): env first,
 *  then the per-user setting. Anonymous use stays legal — just heavily capped. */
async function openverseToken(): Promise<string | null> {
  const fromEnv = process.env.IBISMUH_STUDIO_OPENVERSE_KEY?.trim();
  if (fromEnv) return fromEnv;
  const fromSettings = await getUserSetting("music.openverse.key").catch(() => null);
  return fromSettings?.trim() || null;
}

const openverseHeaders = async (): Promise<Record<string, string>> => {
  const headers: Record<string, string> = { "User-Agent": OPENVERSE_UA, Accept: "application/json" };
  const token = await openverseToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

/** Search Openverse for freely-licensed AUDIO (official /v1/audio/ endpoint).
 *  NC/ND are filtered at the API; the gate re-runs per candidate so a search
 *  result IS the recommendation with evidence attached. */
export async function searchOpenverseMusic(query: string, limit = 12): Promise<OpenverseCandidate[]> {
  const capped = Math.max(1, Math.min(limit, SEARCH_LIMIT_MAX));
  const url = new URL(`${OPENVERSE_API}/audio/`);
  url.searchParams.set("q", query.trim());
  url.searchParams.set("license", OPENVERSE_LICENSE_FILTER);
  url.searchParams.set("page_size", String(capped));
  url.searchParams.set("mature", "false");

  const res = await fetch(url, { headers: await openverseHeaders(), signal: AbortSignal.timeout(20_000) });
  if (res.status === 429) {
    throw new Error("Openverse rate limit reached — the anonymous caps are low; add a free API key (openverse.org/api) or try again later");
  }
  if (res.status === 401) {
    throw new Error("Openverse rejected the configured API key (HTTP 401) — check the key or remove it to search anonymously");
  }
  if (!res.ok) throw new Error(`Openverse search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { results?: OpenverseAudioDetail[] };

  const candidates: OpenverseCandidate[] = [];
  for (const item of data.results ?? []) {
    if (!item.id || !item.url) continue;
    const code = item.license ?? "";
    const licenseName = openverseLicenseName(code, item.license_version ?? null);
    const gate = licenseAllowed(code, licenseName, null);
    candidates.push({
      assetId: item.id,
      title: item.title || "Untitled Openverse track",
      pageUrl: item.foreign_landing_url ?? `https://api.openverse.org/v1/audio/${item.id}/`,
      fileUrl: item.url,
      mime: item.filetype ? `audio/${item.filetype}` : null,
      sizeBytes: item.filesize ?? null,
      licenseShortName: licenseName,
      licenseUrl: item.license_url ?? null,
      licenseCode: code,
      artist: item.creator ?? null,
      attributionRequired: code === "by" || code === "by-sa",
      licenseAllowed: gate.allowed,
      licenseRefusalReason: gate.reason,
      descriptionUrl: item.foreign_landing_url ?? null,
    });
  }
  return candidates.sort((a, b) => Number(b.licenseAllowed) - Number(a.licenseAllowed));
}

/**
 * Acquire ONE Openverse asset through the same 10 steps as Commons:
 *   1  authorization   — the route checked the registry's ACTIVE verdict
 *   2  identity        — fresh /v1/audio/{id} metadata (never the search page)
 *   3  idempotency     — an org row with the same sourceUrl returns as-is
 *   4  license verify  — the shared gate re-runs on FRESH metadata
 *   5  size admission  — the track byte ceiling (or the post-download ceiling
 *                        when the API does not report a size)
 *   6  download        — the API-provided direct URL only
 *   7  media verify    — magic bytes + the ffprobe audio wall (the ingest chain)
 *   8  anchor          — 48 kHz stereo FLAC at −16 LUFS (the house ingest chain)
 *   9  provenance      — source URL, creator, license name/url/version,
 *                        retrievedAt, sha256 fingerprint, $0 cost, §4 notice
 *   10 library ingest  — the quota/storage walls ride ingestUploadedTrack;
 *                        the row classifies C (channelVerified)
 */
export async function acquireOpenverseAsset(input: {
  assetId: string;
  orgId: string;
}): Promise<AcquisitionReceipt> {
  const steps: AcquisitionReceipt["steps"] = [];
  const mark = (step: number, name: string, ok: boolean, detail: string) => {
    steps.push({ step, name, ok, detail });
    if (!ok) throw new AcquisitionError(steps, detail);
  };

  // 2 — identity: the asset's CURRENT metadata, fresh from the API.
  steps.push({ step: 2, name: "identity", ok: true, detail: `resolving asset ${input.assetId} through the official Openverse API` });
  const detailRes = await fetch(`${OPENVERSE_API}/audio/${input.assetId}/`, {
    headers: await openverseHeaders(),
    signal: AbortSignal.timeout(20_000),
  });
  if (!detailRes.ok) {
    const detail = `the asset "${input.assetId}" does not resolve on Openverse (HTTP ${detailRes.status})`;
    steps.push({ step: 2, name: "identity", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const asset = (await detailRes.json()) as OpenverseAudioDetail;

  // 3 — idempotency: an org row for the same source page returns as-is.
  const pageUrl = asset.foreign_landing_url ?? `${OPENVERSE_API}/audio/${input.assetId}/`;
  const existing = await db.musicTrack.findFirst({
    where: { organizationId: input.orgId, sourceUrl: pageUrl },
  });
  if (existing) {
    steps.push({ step: 3, name: "idempotency", ok: true, detail: `already in this org's library (track ${existing.id}) — no second download` });
    return { steps, track: dtoOf(existing), costMicros: 0 };
  }
  steps.push({ step: 3, name: "idempotency", ok: true, detail: "no existing row — proceeding" });

  // 4 — license verification on FRESH metadata (the same shared gate).
  const code = asset.license ?? "";
  const licenseName = openverseLicenseName(code, asset.license_version ?? null);
  const gate = licenseAllowed(code, licenseName, null);
  mark(4, "license verify", gate.allowed, gate.allowed
    ? `verified: ${licenseName} (${asset.license_url ?? "license URL not reported by the API"})`
    : gate.reason ?? "license refused");

  // 5 — size admission BEFORE the transfer (the API may not report a size —
  // then the ceiling is enforced on the downloaded bytes at step 6).
  const size = asset.filesize ?? null;
  if (size !== null && size > MAX_TRACK_BYTES) {
    mark(5, "size admission", false, `the asset is ${(size / 1024 / 1024).toFixed(1)} MB — over the ${(MAX_TRACK_BYTES / 1024 / 1024).toFixed(0)} MB ceiling`);
  }
  mark(5, "size admission", true, size !== null
    ? `${(size / 1024 / 1024).toFixed(2)} MB admitted`
    : "size not reported by the API — admitted provisionally, the download ceiling still applies");

  // 6 — download through the API-provided URL only.
  const fileUrl = asset.url;
  if (!fileUrl) {
    const detail = "the API returned no direct file URL — nothing to download";
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const res = await fetch(fileUrl, { headers: { "User-Agent": OPENVERSE_UA }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    const detail = `the download failed: HTTP ${res.status}`;
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_TRACK_BYTES) {
    const detail = `the downloaded file is ${(buffer.length / 1024 / 1024).toFixed(1)} MB — over the ${(MAX_TRACK_BYTES / 1024 / 1024).toFixed(0)} MB ceiling`;
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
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
  // the C-classified row. provenanceJson carries the FULL record including
  // the ToS §4 notice.
  const creator = asset.creator ?? null;
  const attributionRequired = code === "by" || code === "by-sa";
  const attributionText = attributionRequired
    ? `${creator ?? asset.title ?? input.assetId} — ${licenseName}, via Openverse (${pageUrl})`
    : undefined;
  const trademarkNotice = "Made using Openverse; not endorsed or certified by Openverse.";
  const meta01: UploadTrackMeta = {
    name: (asset.title ?? "Openverse track").replace(/^File:/, "").slice(0, 80) || "Openverse track",
    moods: "",
    licenseType: licenseName,
    sourceUrl: pageUrl,
    commercialUse: true, // the gate already proved commercial use; the classifier still decides the category
    attributionRequired,
    attributionText,
    licenseEvidence: asset.license_url ?? pageUrl,
    licenseUrl: asset.license_url ?? undefined,
    licenseVersion: versionOf(licenseName) ?? undefined,
    contentIdNotes: `Acquired via the official Openverse API — per-asset license metadata verified at acquisition (${new Date().toISOString()}). ${trademarkNotice}`,
  };
  let track: MusicTrack;
  try {
    track = await ingestUploadedTrack(buffer, meta01, {
      channelVerified: true,
      sourceProvider: "openverse",
      provenanceExtra: {
        channel: "openverse",
        assetId: input.assetId,
        assetPageUrl: pageUrl,
        fileUrl,
        licenseCode: code,
        licenseShortName: licenseName,
        licenseUrl: asset.license_url ?? null,
        licenseVersion: asset.license_version ?? null,
        creator,
        provider: asset.provider ?? null,
        source: asset.source ?? null,
        durationMs: asset.duration ?? null,
        attributionRequired,
        retrievedAt: new Date().toISOString(),
        acquiredBytes: buffer.length,
        costMicros: 0,
        trademarkNotice,
        acquisition: "controlled pipeline (10-step receipt retained by the caller)",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    steps.push({ step: 8, name: "anchor + ingest", ok: false, detail: message });
    throw new AcquisitionError(steps, `the ingest chain refused the asset: ${message}`);
  }
  steps.push({ step: 8, name: "anchor", ok: true, detail: "transcoded to 48 kHz stereo FLAC anchored at −16 LUFS (the house ingest chain)" });
  steps.push({ step: 9, name: "provenance", ok: true, detail: "source URL, creator, license metadata, retrievedAt, sha256 fingerprint retained on the row" });
  steps.push({ step: 10, name: "library ingest", ok: true, detail: `track ${track.id} ingested through the quota/storage walls — cost $0` });

  acqLog.info("openverse acquisition completed", { assetId: input.assetId, trackId: track.id, bytes: buffer.length });
  return { steps, track: dtoOf(track), costMicros: 0 };
}

// ---------- ccMixter channel (activated 2026-11-29 — the "no API" reason was wrong) ----------
//
// The official query API (ccmixter.org/api/query?f=json) was verified live:
//   • every record carries license_url (machine-readable, e.g. /licenses/by/4.0/)
//     and license_name ("Attribution (4.0)"), the per-file sha1, direct
//     download_url and byte sizes;
//   • lic=by filters the attribution pool at the source (NC never fetched);
//   • ids={upload_id} re-resolves ONE record for the acquire identity step.
// The shared gate still re-verifies every record on FRESH metadata — NC
// variants that slip through the pool filter and unrecognized pools refuse.
// Attribution is mandatory on this channel by definition (the pool is CC BY).

const CCMIXTER_API = "https://ccmixter.org/api/query";
const CCMIXTER_UA = COMMONS_UA;

interface CcmixterFile {
  file_id?: number;
  file_name?: string;
  download_url?: string;
  file_rawsize?: number;
  file_format_info?: { mime_type?: string; "media-type"?: string };
  file_extra?: { sha1?: string };
}

interface CcmixterRecord {
  upload_id: number;
  upload_name?: string;
  user_name?: string;
  user_real_name?: string;
  file_page_url?: string;
  license_url?: string;
  license_name?: string;
  files?: CcmixterFile[];
}

export interface CcmixterCandidate {
  assetId: string;
  title: string;
  pageUrl: string;
  fileUrl: string | null;
  mime: string | null;
  sizeBytes: number | null;
  licenseShortName: string | null;
  licenseUrl: string | null;
  licenseCode: string | null;
  artist: string | null;
  attributionRequired: boolean;
  licenseAllowed: boolean;
  licenseRefusalReason: string | null;
  descriptionUrl: string | null;
}

/** ccMixter license_url/name → the canonical name the row + receipts carry. */
export function ccmixterLicenseName(licenseUrl: string | null, licenseName: string | null): string {
  const url = licenseUrl ?? "";
  const version = /\b(\d+\.\d+)\b/.exec(url)?.[1] ?? /\b(\d+\.\d+)\b/.exec(licenseName ?? "")?.[1] ?? null;
  if (/\/licenses\/by-sa\//.test(url)) return version ? `CC BY-SA ${version}` : "CC BY-SA";
  if (/\/licenses\/by\//.test(url)) return version ? `CC BY ${version}` : "CC BY";
  if (/\/publicdomain\//.test(url)) return "Public Domain";
  return (licenseName ?? "").trim() || "Unrecognized license";
}

const audioFileOf = (record: CcmixterRecord): CcmixterFile | null =>
  (record.files ?? []).find((f) => f.download_url && (f.file_format_info?.["media-type"] ?? "audio") === "audio") ?? null;

/** Search ccMixter for CC BY-licensed audio (official query API, lic=by pool). */
export async function searchCcmixterMusic(query: string, limit = 12): Promise<CcmixterCandidate[]> {
  const capped = Math.max(1, Math.min(limit, SEARCH_LIMIT_MAX));
  const url = new URL(CCMIXTER_API);
  url.searchParams.set("f", "json");
  // q= is the API's full-text search param (verified live: any= is ignored).
  url.searchParams.set("q", query.trim());
  url.searchParams.set("lic", "by");
  url.searchParams.set("limit", String(capped));

  let res: Response;
  try {
    res = await fetch(url, { headers: { "User-Agent": CCMIXTER_UA, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  } catch (err) {
    // The raw undici cause (ECONNRESET, ETIMEDOUT, DNS, TLS…) is the only
    // actionable part of a generic "fetch failed" — surface it by name.
    const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
    throw new Error(`ccMixter search failed: ${(err as Error).message}${cause ? ` — cause: ${cause.code ?? cause.message}` : ""}`);
  }
  if (!res.ok) throw new Error(`ccMixter search failed: HTTP ${res.status}`);
  const records = (await res.json()) as CcmixterRecord[];

  const candidates: CcmixterCandidate[] = [];
  for (const record of records) {
    if (!record.upload_id) continue;
    const file = audioFileOf(record);
    const licenseNameRaw = record.license_name ?? null;
    const licenseShortName = ccmixterLicenseName(record.license_url ?? null, licenseNameRaw);
    const gate = licenseAllowed(licenseShortName, licenseShortName, licenseNameRaw);
    candidates.push({
      assetId: String(record.upload_id),
      title: record.upload_name || "Untitled ccMixter track",
      pageUrl: record.file_page_url ?? `https://ccmixter.org/api/query?f=json&ids=${record.upload_id}`,
      fileUrl: file?.download_url ?? null,
      mime: file?.file_format_info?.mime_type ?? null,
      sizeBytes: file?.file_rawsize ?? null,
      licenseShortName,
      licenseUrl: record.license_url ?? null,
      licenseCode: licenseShortName,
      artist: record.user_real_name || record.user_name || null,
      attributionRequired: gate.allowed,
      licenseAllowed: gate.allowed,
      licenseRefusalReason: gate.reason,
      descriptionUrl: record.file_page_url ?? null,
    });
  }
  return candidates.sort((a, b) => Number(b.licenseAllowed) - Number(a.licenseAllowed));
}

/**
 * Acquire ONE ccMixter track through the same 10 steps as Commons/Openverse:
 *   1  authorization   — the route checked the registry's ACTIVE verdict
 *   2  identity        — the record re-resolved FRESH via ids={upload_id}
 *   3  idempotency     — an org row with the same sourceUrl returns as-is
 *   4  license verify  — the shared gate re-runs on FRESH metadata
 *   5  size admission  — the track byte ceiling, before any transfer
 *   6  download        — the API-provided download_url only
 *   7  media verify    — magic bytes + the ffprobe audio wall (the ingest chain)
 *   8  anchor          — 48 kHz stereo FLAC at −16 LUFS (the house ingest chain)
 *   9  provenance      — source page, uploader, license name/url, per-file sha1,
 *                        retrievedAt, sha256 fingerprint, $0 cost
 *   10 library ingest  — the quota/storage walls ride ingestUploadedTrack;
 *                        the row classifies C (channelVerified)
 */
export async function acquireCcmixterAsset(input: {
  assetId: string;
  orgId: string;
}): Promise<AcquisitionReceipt> {
  const steps: AcquisitionReceipt["steps"] = [];
  const mark = (step: number, name: string, ok: boolean, detail: string) => {
    steps.push({ step, name, ok, detail });
    if (!ok) throw new AcquisitionError(steps, detail);
  };

  // 2 — identity: the record's CURRENT metadata, fresh from the API.
  steps.push({ step: 2, name: "identity", ok: true, detail: `resolving upload ${input.assetId} through the official ccMixter API` });
  const url = new URL(CCMIXTER_API);
  url.searchParams.set("f", "json");
  url.searchParams.set("ids", input.assetId);
  const idRes = await fetch(url, { headers: { "User-Agent": CCMIXTER_UA, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!idRes.ok) {
    const detail = `the upload "${input.assetId}" does not resolve on ccMixter (HTTP ${idRes.status})`;
    steps.push({ step: 2, name: "identity", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const records = (await idRes.json()) as CcmixterRecord[];
  const record = records.find((r) => String(r.upload_id) === input.assetId);
  if (!record) {
    const detail = `the upload "${input.assetId}" does not resolve on ccMixter (renamed or removed?)`;
    steps.push({ step: 2, name: "identity", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }

  // 3 — idempotency: an org row for the same source page returns as-is.
  const pageUrl = record.file_page_url ?? `https://ccmixter.org/api/query?f=json&ids=${input.assetId}`;
  const existing = await db.musicTrack.findFirst({
    where: { organizationId: input.orgId, sourceUrl: pageUrl },
  });
  if (existing) {
    steps.push({ step: 3, name: "idempotency", ok: true, detail: `already in this org's library (track ${existing.id}) — no second download` });
    return { steps, track: dtoOf(existing), costMicros: 0 };
  }
  steps.push({ step: 3, name: "idempotency", ok: true, detail: "no existing row — proceeding" });

  // 4 — license verification on FRESH metadata (the shared gate).
  const licenseShortName = ccmixterLicenseName(record.license_url ?? null, record.license_name ?? null);
  const gate = licenseAllowed(licenseShortName, licenseShortName, record.license_name ?? null);
  mark(4, "license verify", gate.allowed, gate.allowed
    ? `verified: ${licenseShortName} (${record.license_url ?? "license URL not reported by the API"})`
    : gate.reason ?? "license refused");

  // 5 — size admission BEFORE the transfer.
  const file = audioFileOf(record);
  const size = file?.file_rawsize ?? null;
  if (size !== null && size > MAX_TRACK_BYTES) {
    mark(5, "size admission", false, `the asset is ${(size / 1024 / 1024).toFixed(1)} MB — over the ${(MAX_TRACK_BYTES / 1024 / 1024).toFixed(0)} MB ceiling`);
  }
  mark(5, "size admission", true, size !== null ? `${(size / 1024 / 1024).toFixed(2)} MB admitted` : "size not reported by the API — the download ceiling still applies");

  // 6 — download through the API-provided URL only.
  const fileUrl = file?.download_url;
  if (!fileUrl) {
    const detail = "the API returned no direct download URL — nothing to download";
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const res = await fetch(fileUrl, { headers: { "User-Agent": CCMIXTER_UA }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    const detail = `the download failed: HTTP ${res.status}`;
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_TRACK_BYTES) {
    const detail = `the downloaded file is ${(buffer.length / 1024 / 1024).toFixed(1)} MB — over the ${(MAX_TRACK_BYTES / 1024 / 1024).toFixed(0)} MB ceiling`;
    steps.push({ step: 6, name: "download", ok: false, detail });
    throw new AcquisitionError(steps, detail);
  }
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
  // the C-classified row. The pool is attribution by definition — credit is
  // mandatory and kept verbatim on the row.
  const artist = record.user_real_name || record.user_name || null;
  const attributionText = `${artist ?? record.upload_name ?? input.assetId} — ${licenseShortName}, via ccMixter (${pageUrl})`;
  const sha1 = file?.file_extra?.sha1 ?? null;
  const meta01: UploadTrackMeta = {
    name: (record.upload_name ?? "ccMixter track").slice(0, 80) || "ccMixter track",
    moods: "",
    licenseType: licenseShortName,
    sourceUrl: pageUrl,
    commercialUse: true, // the gate already proved commercial use; the classifier still decides the category
    attributionRequired: true,
    attributionText,
    licenseEvidence: record.license_url ?? pageUrl,
    licenseUrl: record.license_url ?? undefined,
    licenseVersion: versionOf(licenseShortName) ?? undefined,
    contentIdNotes: `Acquired via the official ccMixter API — per-track license metadata verified at acquisition (${new Date().toISOString()}).${sha1 ? ` Per-file sha1 evidence: ${sha1}.` : ""}`,
  };
  let track: MusicTrack;
  try {
    track = await ingestUploadedTrack(buffer, meta01, {
      channelVerified: true,
      sourceProvider: "ccmixter",
      provenanceExtra: {
        channel: "ccmixter",
        assetId: input.assetId,
        assetPageUrl: pageUrl,
        fileUrl,
        fileName: file?.file_name ?? null,
        licenseNameRaw: record.license_name ?? null,
        licenseUrl: record.license_url ?? null,
        uploader: record.user_name ?? null,
        artist,
        fileSha1: sha1,
        attributionRequired: true,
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
  steps.push({ step: 9, name: "provenance", ok: true, detail: "source page, uploader, license metadata, per-file sha1, retrievedAt, sha256 fingerprint retained on the row" });
  steps.push({ step: 10, name: "library ingest", ok: true, detail: `track ${track.id} ingested through the quota/storage walls — cost $0` });

  acqLog.info("ccmixter acquisition completed", { assetId: input.assetId, trackId: track.id, bytes: buffer.length });
  return { steps, track: dtoOf(track), costMicros: 0 };
}
