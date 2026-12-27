import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { getProjectState } from "@/lib/ibismuh/repo";
import { directVisualStory } from "@/lib/ibismuh/visual-director";
import { approveStoryAsset, buildSceneStoryAssetReview, declineStoryAsset, replaceStoryAsset, selectStoryAsset, type AssetSelection, type StoryAssetRecord } from "@/lib/ibismuh/story-asset-catalog";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const RIGHTS = new Set(["approved", "provider-licensed", "attribution-required"]);
const policy = (value: string | null | undefined): boolean => value === "islamic-history";

function asAsset(row: { id: string; contentHash: string | null; sourcePageUrl: string | null; licenseLabel: string; licenseUrl: string | null; rightsStatus: string; sourceKind: string; storageKey: string | null; width: number | null; height: number | null; requestJson: string | null }): StoryAssetRecord | null {
  if (!row.storageKey || !row.width || !row.height || !row.contentHash || !RIGHTS.has(row.rightsStatus)) return null;
  let meta: Record<string, unknown> = {};
  try { meta = row.requestJson ? JSON.parse(row.requestJson) as Record<string, unknown> : {}; } catch { return null; }
  const list = (key: string): string[] => Array.isArray(meta[key]) ? meta[key].filter((v): v is string => typeof v === "string") : [];
  return { id: row.id, checksum: row.contentHash, sourceUrl: row.sourcePageUrl ?? "", license: { spdx: row.licenseLabel, sourceUrl: row.licenseUrl ?? row.sourcePageUrl ?? undefined, approved: true }, width: row.width, height: row.height, aspectRatio: Number((row.width / row.height).toFixed(6)), subject: list("subject"), action: list("action"), location: typeof meta.location === "string" ? meta.location : undefined, era: typeof meta.era === "string" ? meta.era : undefined, style: typeof meta.style === "string" ? meta.style : undefined, palette: list("palette"), focalRegion: typeof meta.focalRegion === "string" ? meta.focalRegion as StoryAssetRecord["focalRegion"] : undefined, safetyFlags: list("safetyFlags"), previewKey: typeof meta.thumbnailKey === "string" ? meta.thumbnailKey : row.storageKey, storageKey: row.storageKey, provenance: row.sourceKind === "stock" ? "stock" : row.sourceKind === "uploaded" ? "upload" : "generated", rightsStatus: row.rightsStatus as StoryAssetRecord["rightsStatus"], faceStatus: meta.faceStatus === "none" || meta.faceStatus === "non-prominent" || meta.faceStatus === "prominent" ? meta.faceStatus : "unknown" };
}

async function load(id: string) {
  const state = await getProjectState(id);
  if (state.project.lane !== "story") throw new Error("story asset review is only available for Ken Burns Scene Story projects");
  const project = await db.studioProject.findFirst({ where: { id, organizationId: orgId() } });
  if (!project) throw new Error("project not found");
  const rows = await db.mediaAsset.findMany({ where: { organizationId: orgId(), kind: "image", OR: [{ videoId: null }, { videoId: id }] }, orderBy: { createdAt: "asc" } });
  const assets = rows.map(asAsset).filter((v): v is StoryAssetRecord => Boolean(v));
  const projectPolicy = (JSON.parse(project.briefJson) as { contentPolicy?: string }).contentPolicy;
  const briefs = directVisualStory((state.planRevision?.laneScenes ?? []).map((s, index) => ({ id: s.id, index, narration: s.narration, visualIntent: s.visualIntent ?? "" })), { topic: state.brief.topic, tone: state.brief.tone });
  const eventRows = await db.studioEvent.findMany({ where: { projectId: id, organizationId: orgId(), stage: "story-asset-decision" }, orderBy: { createdAt: "asc" } });
  const decisions = eventRows.map((row) => { try { return JSON.parse(row.message) as { sceneId: string; assetId: string | null; status: string; reason: string; planRevisionId?: string; planRevision?: number; planFingerprint?: string; contentPolicy?: string }; } catch { return null; } }).filter((d): d is { sceneId: string; assetId: string | null; status: string; reason: string; planRevisionId?: string; planRevision?: number; planFingerprint?: string; contentPolicy?: string } => Boolean(d));
  const currentRevision = state.planRevision;
  const validDecision = (d: typeof decisions[number]) =>
    (!d.planRevisionId || d.planRevisionId === currentRevision?.id) &&
    (!d.planRevision || d.planRevision === currentRevision?.revision) &&
    (!d.planFingerprint || d.planFingerprint === currentRevision?.fingerprint) &&
    (!d.contentPolicy || d.contentPolicy === (projectPolicy ?? "standard"));
  const latest = new Map(decisions.filter(validDecision).map((d) => [d.sceneId, d]));
  const prior = [...latest.values()].filter((d) => d.status !== "declined" && d.assetId).map((d) => d.assetId as string);
  const reviews = buildSceneStoryAssetReview(briefs.shots, assets, { priorAssetIds: prior, islamicHistory: policy(projectPolicy) });
  // KB-04 preview parity: expose the approved scene asset's real dimensions
  // and focal region so the browser preview can resolve the SAME KB-03
  // camera the export resolves. Approved only — generateAssetsForPlan binds
  // approved library images, so only those reach the render.
  const rowsById = new Map(rows.map((row) => [row.id, row] as const));
  for (const review of reviews) {
    const saved = latest.get(review.sceneId);
    if (saved) review.selection = { sceneId: review.sceneId, narration: review.narration, assetId: saved.assetId, status: saved.status as AssetSelection["status"], reason: saved.reason ?? "restored from project decision" };
    review.match.candidates = review.match.candidates.map((candidate) => ({ ...candidate, previewUrl: `/api/media-assets/${candidate.asset.id}` }));
    const boundId = review.selection.status === "approved" ? review.selection.assetId : null;
    const boundRow = boundId ? rowsById.get(boundId) : undefined;
    const boundMeta = boundRow ? (() => { let meta: Record<string, unknown> = {}; try { meta = boundRow.requestJson ? JSON.parse(boundRow.requestJson) as Record<string, unknown> : {}; } catch { meta = {}; } return meta; })() : {};
    review.selectedAsset = boundRow && boundRow.width && boundRow.height && typeof boundMeta.focalRegion === "string"
      ? { id: boundRow.id, width: boundRow.width, height: boundRow.height, focalRegion: boundMeta.focalRegion as string }
      : null;
  }
  return { state, project, projectPolicy, briefs, assets, reviews, decisions: [...latest.values()] };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  try { const { reviews, projectPolicy } = await load((await ctx.params).id); return NextResponse.json({ scenes: reviews, contentPolicy: projectPolicy ?? "standard", workflow: "studio-story-editor", sharedCatalog: true, preservesNarration: true }); } catch (e) { return errorResponse(e); }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  try {
    const id = (await ctx.params).id; const body = await req.json().catch(() => null) as { sceneId?: unknown; assetId?: unknown; action?: unknown; reason?: unknown } | null;
    const loaded = await load(id); const sceneId = typeof body?.sceneId === "string" ? body.sceneId : ""; const action = body?.action === "replace" || body?.action === "approve" || body?.action === "decline" ? body.action : "select";
    const shot = loaded.briefs.shots.find((s) => s.sceneId === sceneId); if (!shot) return NextResponse.json({ error: "unknown sceneId" }, { status: 404 });
    const current = loaded.reviews.find((r) => r.sceneId === sceneId)?.selection ?? { sceneId, narration: shot.narration, assetId: null, status: "candidate", reason: "" };
    const assetId = typeof body?.assetId === "string" ? body.assetId : null; const opts = { islamicHistory: policy(loaded.projectPolicy) }; let selection: AssetSelection;
    if (action === "decline") selection = declineStoryAsset(current, typeof body?.reason === "string" ? body.reason : undefined);
    else { if (!assetId) throw new Error("assetId is required"); if (action === "replace") selection = replaceStoryAsset(current, assetId, typeof body?.reason === "string" ? body.reason : "editor replacement", shot, loaded.assets, opts); else if (action === "approve") selection = approveStoryAsset({ ...current, assetId }, shot, loaded.assets, opts); else selection = selectStoryAsset(current, assetId, shot, loaded.assets, opts); }
    await db.studioEvent.create({ data: { projectId: id, organizationId: orgId(), stage: "story-asset-decision", sceneRef: sceneId, level: "info", message: JSON.stringify({ sceneId, assetId: selection.assetId, status: selection.status, reason: selection.reason, actor: auth.ctx.userId, planRevisionId: loaded.state.planRevision?.id ?? null, planRevision: loaded.state.planRevision?.revision ?? null, planFingerprint: loaded.state.planRevision?.fingerprint ?? null, contentPolicy: loaded.projectPolicy ?? "standard" }) } });
    return NextResponse.json({ sceneId, selection, narration: shot.narration, reused: selection.status === "approved" });
  } catch (e) { return errorResponse(e); }
}
