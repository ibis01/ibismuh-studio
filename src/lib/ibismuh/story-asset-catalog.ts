// KB-02 Stage 2 — the story/ken-burns adapter over the existing catalog and
// storage contracts.  It stores metadata and storage keys only; image bytes
// remain in the configured object store (or local uploads in tests).
import { createHash } from "node:crypto";
import type { CatalogLicense } from "./catalog/contracts";
import type { VisualShotBrief } from "./visual-director";

export interface StoryAssetInput {
  bytes: Uint8Array;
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
}

export interface StoryAssetRecord {
  id: string;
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

function licenseIsAdmissible(license: CatalogLicense): boolean {
  return Boolean(license.approved && license.spdx.trim() && license.sourceUrl?.trim());
}

/** Idempotent, fail-closed ingestion. A repeated checksum never creates a row. */
export function ingestStoryAssets(inputs: readonly StoryAssetInput[], existing: readonly StoryAssetRecord[] = []): IngestionResult {
  const byChecksum = new Map(existing.map((row) => [row.checksum, row]));
  const records = [...existing];
  const rejected: IngestionResult["rejected"] = [];
  let duplicates = 0;
  for (const input of inputs) {
    if (!licenseIsAdmissible(input.license)) {
      rejected.push({ sourceUrl: input.sourceUrl, reason: "missing approved ownership/commercial-use license evidence" });
      continue;
    }
    if (input.width <= 0 || input.height <= 0 || !input.previewKey || !input.storageKey) {
      rejected.push({ sourceUrl: input.sourceUrl, reason: "invalid dimensions or storage/preview key" });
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

function hasFace(asset: StoryAssetRecord): boolean {
  const tags = [...asset.subject, ...asset.safetyFlags].flatMap(norm);
  return tags.some((tag) => ["face", "portrait", "prophet", "religious-figure", "prominent-figure"].includes(tag));
}

function scoreAsset(shot: VisualShotBrief, asset: StoryAssetRecord, prior: readonly StoryAssetRecord[]): StoryAssetCandidate {
  const query = new Set([...shot.assetNeeds.searchTerms, shot.subject, shot.action, shot.setting].flatMap(norm));
  const subject = new Set(asset.subject.flatMap(norm));
  const action = new Set(asset.action.flatMap(norm));
  const terms = (set: Set<string>): number => [...query].filter((term) => set.has(term)).length;
  const subjectHits = terms(subject);
  const actionHits = terms(action);
  const reasons: string[] = [];
  let score = subjectHits * 40 + actionHits * 30;
  if (asset.location && shot.setting.toLowerCase().includes(asset.location)) { score += 15; reasons.push("setting matches"); }
  if (asset.era && shot.narration.toLowerCase().includes(asset.era)) { score += 8; reasons.push("era matches"); }
  if (asset.style && shot.assetNeeds.requiredTags.some((tag) => tag.includes(asset.style ?? ""))) { score += 5; reasons.push("style matches"); }
  if (subjectHits) reasons.push(`${subjectHits} subject term match${subjectHits === 1 ? "" : "es"}`);
  if (actionHits) reasons.push(`${actionHits} action term match${actionHits === 1 ? "" : "es"}`);
  if (prior.some((row) => row.id === asset.id)) { score -= 12; reasons.push("repeated asset penalty"); }
  return { asset, score, reasons };
}

/** Deterministic retrieval with mandatory rights/policy filters and an honest no-match. */
export function matchStoryAsset(shot: VisualShotBrief, assets: readonly StoryAssetRecord[], options: { priorAssetIds?: readonly string[]; islamicHistory?: boolean } = {}): StoryAssetMatch {
  const prior = assets.filter((asset) => options.priorAssetIds?.includes(asset.id));
  const eligible = assets.filter((asset) => licenseIsAdmissible(asset.license) && !asset.safetyFlags.includes("restricted") && !(options.islamicHistory && hasFace(asset)));
  const ranked = eligible.map((asset) => scoreAsset(shot, asset, prior)).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
  if (ranked.length === 0) return { status: "no-match", sceneId: shot.sceneId, narration: shot.narration, candidates: [], reason: "no licensed, policy-safe asset matches the subject/action query" };
  return { status: "matched", sceneId: shot.sceneId, narration: shot.narration, candidates: ranked.slice(0, 3), reason: "ranked subject/action first, then context and continuity" };
}

export interface AssetSelection { sceneId: string; assetId: string | null; status: "candidate" | "selected" | "approved" | "no-match"; reason: string; }
export function selectStoryAsset(selection: AssetSelection, assetId: string): AssetSelection { return { ...selection, assetId, status: "selected", reason: "user selected candidate" }; }
export function replaceStoryAsset(selection: AssetSelection, assetId: string, reason: string): AssetSelection { return { ...selection, assetId, status: "selected", reason: `user replacement: ${reason}` }; }
export function approveStoryAsset(selection: AssetSelection): AssetSelection { return { ...selection, status: "approved", reason: "user approved asset for this scene" }; }
