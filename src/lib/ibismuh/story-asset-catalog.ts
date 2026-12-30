// KB-02 Stage 2 — the story/ken-burns adapter over the existing catalog and
// storage contracts.  It stores metadata and storage keys only; image bytes
// remain in the configured object store (or local uploads in tests).
import { createHash } from "node:crypto";
import type { CatalogLicense } from "./catalog/contracts";
import type { VisualShotBrief } from "./visual-director";

export interface StoryAssetInput {
  bytes: Uint8Array;
  kind?: "image" | "video";
  durationMs?: number;
  mutedVideoVerified?: boolean;
  sourceUrl: string;
  license: CatalogLicense;
  width: number;
  height: number;
  subject: string[];
  action: string[];
  location?: string;
  era?: string;
  style?: string;
  palette?: string[];
  focalRegion?: "left" | "center" | "right" | "top" | "bottom";
  safetyFlags?: string[];
  previewKey: string;
  storageKey: string;
  /** Per-row rights/provenance from the existing catalog or storage ledger. */
  provenance: "hand-authored" | "upload" | "traced" | "generated" | "stock";
  rightsStatus: "approved" | "provider-licensed" | "attribution-required" | "unreviewed" | "restricted" | "rejected";
  faceStatus?: "none" | "non-prominent" | "prominent" | "unknown";
}

export interface StoryAssetRecord {
  id: string;
  /** Omitted by older still-image fixtures. */
  kind?: "image" | "video";
  durationMs?: number;
  mutedVideoVerified?: boolean;
  checksum: string;
  sourceUrl: string;
  license: CatalogLicense;
  width: number;
  height: number;
  aspectRatio: number;
  subject: string[];
  action: string[];
  location?: string;
  era?: string;
  style?: string;
  palette: string[];
  focalRegion?: StoryAssetInput["focalRegion"];
  safetyFlags: string[];
  previewKey: string;
  storageKey: string;
  provenance: StoryAssetInput["provenance"];
  rightsStatus: StoryAssetInput["rightsStatus"];
  faceStatus: NonNullable<StoryAssetInput["faceStatus"]>;
}

export interface IngestionResult {
  records: StoryAssetRecord[];
  admitted: number;
  duplicates: number;
  rejected: Array<{ sourceUrl: string; reason: string }>;
}

const norm = (value: string): string[] => value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const unique = (values: readonly string[]): string[] => [...new Set(values.map((v) => v.trim().toLowerCase()).filter(Boolean))];
const checksumOf = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const BOILERPLATE = new Set("a an and are as at by for from in into is it of on or the their this to was were with editorial illustration illustrative documentary cinematic image visual scene shot holding central idea appropriate natural light hand authored line icon".split(" "));
const MEANINGFUL = (values: readonly string[]): string[] => unique(values.flatMap(norm).filter((value) => !BOILERPLATE.has(value)));

function licenseIsAdmissible(license: CatalogLicense): boolean {
  return Boolean(license.approved && license.spdx.trim() && license.sourceUrl?.trim());
}

function rightsAreAdmissible(row: Pick<StoryAssetInput, "license" | "rightsStatus" | "provenance">): boolean {
  return licenseIsAdmissible(row.license) && ["approved", "provider-licensed", "attribution-required"].includes(row.rightsStatus) && Boolean(row.provenance);
}

/** A bounded stock clip is always a verified, silent MP4 derivative. Metadata
 * is advisory for candidate retrieval; the compositor separately probes the
 * actual bytes and the render gate verifies their SHA-256. */
export const STORY_VIDEO_MAX_BYTES = 64 * 1024 * 1024;
export const STORY_VIDEO_MAX_DURATION_MS = 120_000;
export function validStoryVideoDuration(ms: number | null | undefined): ms is number {
  return typeof ms === "number" && Number.isInteger(ms) && ms >= 1000 && ms <= STORY_VIDEO_MAX_DURATION_MS;
}
export function verifiedStoryVideo(row: {
  kind: string; sourceKind: string; storageKey: string | null; contentHash: string | null;
  durationMs: number | null; width: number | null; height: number | null; bytes: number;
  sourcePageUrl: string | null; licenseLabel: string; licenseUrl: string | null;
  attributionRequired: boolean; attributionText: string | null;
  rightsStatus: string; verificationStatus: string | null; verificationJson: string | null;
  requestJson: string | null;
}): boolean {
  if (row.kind !== "video" || row.sourceKind !== "stock" || row.verificationStatus !== "pass" ||
      !["approved", "provider-licensed", "attribution-required"].includes(row.rightsStatus) || !row.storageKey ||
      !/\.mp4$/i.test(row.storageKey) || !row.contentHash || !/^[a-f0-9]{64}$/.test(row.contentHash) ||
      !row.width || !row.height || row.width < 1 || row.height < 1 || row.width > 3840 || row.height > 3840 ||
      !validStoryVideoDuration(row.durationMs) || row.bytes <= 0 || row.bytes > STORY_VIDEO_MAX_BYTES || !row.sourcePageUrl ||
      !row.licenseLabel.trim() || !row.licenseUrl || ((row.attributionRequired || row.rightsStatus === "attribution-required") && !row.attributionText?.trim())) return false;
  try {
    const source = new URL(row.sourcePageUrl);
    const license = new URL(row.licenseUrl);
    const request = JSON.parse(row.requestJson ?? "{}");
    const verification = JSON.parse(row.verificationJson ?? "{}");
    return source.protocol === "https:" && license.protocol === "https:" && request.storyMutedVideo === true && verification.audioStreams === 0;
  } catch { return false; }
}

export function storyVideoAllowedForPolicy(row: { requestJson: string | null }, islamicHistory: boolean): boolean {
  try {
    const meta = JSON.parse(row.requestJson ?? "{}");
    const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    const tags = strings(meta.safetyFlags).flatMap(norm);
    if (tags.some((tag) => ["restricted", "nsfw", "unsafe"].includes(tag))) return false;
    if (!islamicHistory) return true;
    if (meta.faceStatus !== "none" && meta.faceStatus !== "non-prominent") return false;
    const all = [...strings(meta.subject), ...strings(meta.safetyFlags)].flatMap(norm);
    return !(all.includes("figure") && (all.includes("religious") || all.includes("prominent")));
  } catch { return false; }
}

/** Idempotent, fail-closed ingestion. A repeated checksum never creates a row. */
export function ingestStoryAssets(inputs: readonly StoryAssetInput[], existing: readonly StoryAssetRecord[] = [], options: { resolveStorageKey?: (key: string) => boolean; resolvePreviewKey?: (key: string) => boolean } = {}): IngestionResult {
  const byChecksum = new Map(existing.map((row) => [row.checksum, row]));
  const records = [...existing];
  const rejected: IngestionResult["rejected"] = [];
  let duplicates = 0;
  for (const input of inputs) {
    if (!rightsAreAdmissible(input)) {
      rejected.push({ sourceUrl: input.sourceUrl, reason: "missing approved per-asset rights or provenance evidence" });
      continue;
    }
    if (!Number.isFinite(input.width) || !Number.isFinite(input.height) || input.width <= 0 || input.height <= 0 || !input.previewKey || !input.storageKey || options.resolveStorageKey?.(input.storageKey) === false || options.resolvePreviewKey?.(input.previewKey) === false) {
      rejected.push({ sourceUrl: input.sourceUrl, reason: "invalid dimensions or unresolved storage/preview key" });
      continue;
    }
    if (input.kind === "video" && (!input.mutedVideoVerified || !validStoryVideoDuration(input.durationMs) || input.provenance !== "stock")) {
      rejected.push({ sourceUrl: input.sourceUrl, reason: "stock video requires verified silent bytes and usable clip duration" });
      continue;
    }
    const checksum = checksumOf(input.bytes);
    if (byChecksum.has(checksum)) {
      duplicates += 1;
      continue;
    }
    const row: StoryAssetRecord = {
      id: `story-${checksum.slice(0, 16)}`,
      checksum,
      ...(input.kind === "video" ? { kind: "video" as const, durationMs: input.durationMs, mutedVideoVerified: true } : {}),
      sourceUrl: input.sourceUrl,
      license: { ...input.license },
      width: input.width,
      height: input.height,
      aspectRatio: Number((input.width / input.height).toFixed(6)),
      subject: unique(input.subject),
      action: unique(input.action),
      ...(input.location ? { location: input.location.trim().toLowerCase() } : {}),
      ...(input.era ? { era: input.era.trim().toLowerCase() } : {}),
      ...(input.style ? { style: input.style.trim().toLowerCase() } : {}),
      palette: unique(input.palette ?? []),
      ...(input.focalRegion ? { focalRegion: input.focalRegion } : {}),
      safetyFlags: unique(input.safetyFlags ?? []),
      previewKey: input.previewKey,
      storageKey: input.storageKey,
      provenance: input.provenance,
      rightsStatus: input.rightsStatus,
      faceStatus: input.faceStatus ?? "unknown",
    };
    byChecksum.set(checksum, row);
    records.push(row);
  }
  records.sort((a, b) => a.id.localeCompare(b.id));
  return { records, admitted: records.length - existing.length, duplicates, rejected };
}

export interface StoryAssetCandidate {
  asset: StoryAssetRecord;
  score: number;
  reasons: string[];
}

export interface StoryAssetMatch {
  status: "matched" | "no-match";
  sceneId: string;
  narration: string;
  candidates: StoryAssetCandidate[];
  reason: string;
}

function hasCompoundTag(values: readonly string[], parts: readonly string[]): boolean {
  const normalized = values.flatMap(norm);
  return parts.every((part) => normalized.includes(part));
}

function policyEligible(asset: StoryAssetRecord, islamicHistory: boolean): boolean {
  if (!rightsAreAdmissible(asset)) return false;
  const restricted = asset.safetyFlags.flatMap(norm).some((tag) => ["restricted", "nsfw", "unsafe"].includes(tag));
  if (restricted) return false;
  if (!islamicHistory) return true;
  if (asset.faceStatus === "unknown") return false;
  const prominent = asset.faceStatus === "prominent" || hasCompoundTag([...asset.subject, ...asset.safetyFlags], ["religious", "figure"]) || hasCompoundTag([...asset.subject, ...asset.safetyFlags], ["prominent", "figure"]);
  return !prominent;
}

function scoreAsset(shot: VisualShotBrief, asset: StoryAssetRecord, prior: readonly StoryAssetRecord[]): StoryAssetCandidate {
  const query = new Set(MEANINGFUL([...shot.assetNeeds.searchTerms, shot.subject, shot.action]));
  const subject = new Set(MEANINGFUL(asset.subject));
  const action = new Set(MEANINGFUL(asset.action));
  const terms = (set: Set<string>): number => [...query].filter((term) => set.has(term)).length;
  const subjectHits = terms(subject);
  const actionHits = terms(action);
  const reasons: string[] = [];
  let score = subjectHits * 40 + actionHits * 30;
  if ((subjectHits + actionHits) > 0 && asset.location && shot.setting.toLowerCase().includes(asset.location)) { score += 15; reasons.push("setting matches"); }
  if ((subjectHits + actionHits) > 0 && asset.era && shot.narration.toLowerCase().includes(asset.era)) { score += 8; reasons.push("era matches"); }
  if ((subjectHits + actionHits) > 0 && asset.style && MEANINGFUL(shot.assetNeeds.requiredTags).includes(asset.style)) { score += 5; reasons.push("style matches"); }
  if (subjectHits) reasons.push(`${subjectHits} subject term match${subjectHits === 1 ? "" : "es"}`);
  if (actionHits) reasons.push(`${actionHits} action term match${actionHits === 1 ? "" : "es"}`);
  if (prior.some((row) => row.id === asset.id)) { score -= 12; reasons.push("repeated asset penalty"); }
  return { asset, score, reasons };
}

/** Deterministic retrieval with mandatory rights/policy filters and an honest no-match. */
export function matchStoryAsset(shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { priorAssetIds?: readonly string[]; islamicHistory?: boolean; minimumDurationMs?: number; preferFreshStory?: boolean } = {}): StoryAssetMatch {
  const prior = assets.filter((asset) => options.priorAssetIds?.includes(asset.id));
  const eligible = assets.filter((asset) => policyEligible(asset, options.islamicHistory === true) && (asset.kind !== "video" || (asset.mutedVideoVerified === true && asset.provenance === "stock" && validStoryVideoDuration(asset.durationMs) && asset.durationMs >= (options.minimumDurationMs ?? 0))));
  // Motion is an option only when the source action itself matches the shot.
  const scored = eligible.map((asset) => scoreAsset(shot, asset, options.preferFreshStory ? [] : prior)).filter((hit) => hit.score > 0 && (hit.asset.kind !== "video" || hit.reasons.some((reason) => reason.includes("action term match"))));
  const byRaw = (a: StoryAssetCandidate,b: StoryAssetCandidate): number => b.score-a.score || a.asset.id.localeCompare(b.asset.id);
  let ranked = scored.sort(byRaw);
  if (options.preferFreshStory) {
    // Metadata lexical overlap only, not semantic verification or pixel evidence.
    const source = new Set(MEANINGFUL([shot.narration]));
    const used = new Set(prior.map(row => row.id));
    const reused = (hit: StoryAssetCandidate): number => Number(used.has(hit.asset.id));
    const buckets: [StoryAssetCandidate[], StoryAssetCandidate[]] = [[], []];
    for (const hit of ranked) {
      const grounded = MEANINGFUL([...hit.asset.subject, ...hit.asset.action]).some(term => source.has(term));
      buckets[grounded ? 1 : 0].push(hit);
    }
    const grouped: StoryAssetCandidate[] = [];
    for (const pending of [buckets[1], buckets[0]]) {
      for (let i = 0; i < pending.length;) {
        // Max-anchored cohort, 15 = single setting bonus < action term 30.
        const max = pending[i].score;
        let end = i + 1;
        while (end < pending.length && max - pending[end].score <= 15) end++;
        grouped.push(...pending.slice(i, end).sort((a,b) => reused(a)-reused(b) || byRaw(a,b)));
        i = end;
      }
    }
    ranked = grouped;
    for (const hit of ranked) if (reused(hit)) hit.reasons.push("already chosen for another scene — may be an intentional repeat");
  }
  if (ranked.length === 0) return { status: "no-match", sceneId: shot.sceneId, narration: shot.narration, candidates: [], reason: "no licensed, policy-safe asset matches the subject/action query" };
  return { status: "matched", sceneId: shot.sceneId, narration: shot.narration, candidates: ranked.slice(0, 3), reason: "ranked subject/action first, then context and continuity" };
}

export interface AssetSelection { sceneId: string; narration?: string; assetId: string | null; status: "candidate" | "selected" | "approved" | "declined" | "no-match"; reason: string; }
export interface SceneStoryAssetReview { sceneId: string; narration: string; match: StoryAssetMatch; selection: AssetSelection; }
function eligibleForScene(assetId: string, shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { islamicHistory?: boolean; minimumDurationMs?: number } = {}): StoryAssetRecord {
  const asset = assets.find((row) => row.id === assetId);
  if (!asset || !policyEligible(asset, options.islamicHistory === true)) throw new Error("asset is missing, unlicensed, restricted, or policy-ineligible");
  const match = matchStoryAsset(shot, [asset], options);
  if (match.status !== "matched") throw new Error("asset is not eligible for this scene");
  return asset;
}
export function selectStoryAsset(selection: AssetSelection, assetId: string, shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { islamicHistory?: boolean; minimumDurationMs?: number } = {}): AssetSelection { eligibleForScene(assetId, shot, assets, options); return { ...selection, assetId, status: "selected", reason: "user selected licensed candidate" }; }
export function replaceStoryAsset(selection: AssetSelection, assetId: string, reason: string, shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { islamicHistory?: boolean; minimumDurationMs?: number } = {}): AssetSelection { eligibleForScene(assetId, shot, assets, options); return { ...selection, assetId, status: "selected", reason: `user replacement: ${reason}` }; }
export function approveStoryAsset(selection: AssetSelection, shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { islamicHistory?: boolean; minimumDurationMs?: number } = {}): AssetSelection { if (!selection.assetId) throw new Error("cannot approve a null asset"); eligibleForScene(selection.assetId, shot, assets, options); return { ...selection, status: "approved", reason: "user approved licensed asset for this scene" }; }
export function declineStoryAsset(selection: AssetSelection, reason = "user declined all candidates"): AssetSelection { return { ...selection, assetId: null, status: "declined", reason }; }
export function buildSceneStoryAssetReview(scenes: readonly VisualShotBrief[], assets: readonly StoryAssetRecord[], options: { priorAssetIds?: readonly string[]; islamicHistory?: boolean; minimumDurationMs?: number; preferFreshStory?: boolean } = {}): SceneStoryAssetReview[] {
  return scenes.map((shot) => { const match = matchStoryAsset(shot, assets, options); return { sceneId: shot.sceneId, narration: shot.narration, match, selection: { sceneId: shot.sceneId, narration: shot.narration, assetId: match.candidates[0]?.asset.id ?? null, status: match.status === "matched" ? "candidate" : "no-match", reason: match.reason } }; });
}
export function previewReference(asset: StoryAssetRecord, resolve: (key: string) => string | null): string {
  const resolved = resolve(asset.previewKey);
  if (!resolved) throw new Error("asset preview does not resolve to stored content");
  return resolved;
}
