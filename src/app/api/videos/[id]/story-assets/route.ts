// KB-02 Stage 2 — Scene Story asset review seam.
// This route uses the existing story video, MediaAsset storage ledger and
// SceneMediaDecision history. It does not create a parallel project/demo.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseScenes } from "@/lib/ibismuh/story";
import { directVisualStory } from "@/lib/ibismuh/visual-director";
import {
  approveStoryAsset,
  buildSceneStoryAssetReview,
  declineStoryAsset,
  replaceStoryAsset,
  selectStoryAsset,
  type AssetSelection,
  type StoryAssetRecord,
} from "@/lib/ibismuh/story-asset-catalog";

type Ctx = { params: Promise<{ id: string }> };
const RIGHTS = new Set(["approved", "provider-licensed", "attribution-required"]);

function assetFromRow(row: { id: string; contentHash: string | null; sourcePageUrl: string | null; licenseLabel: string; licenseUrl: string | null; rightsStatus: string; sourceKind: string; storageKey: string | null; width: number | null; height: number | null; requestJson: string | null }): StoryAssetRecord | null {
  if (!row.storageKey || !row.width || !row.height || !row.contentHash || !RIGHTS.has(row.rightsStatus)) return null;
  let queries: string[] = [];
  try { const parsed = row.requestJson ? JSON.parse(row.requestJson) as { queries?: unknown } : null; queries = Array.isArray(parsed?.queries) ? parsed.queries.filter((v): v is string => typeof v === "string") : []; } catch { queries = []; }
  return {
    id: row.id,
    checksum: row.contentHash,
    sourceUrl: row.sourcePageUrl ?? "",
    license: { spdx: row.licenseLabel, sourceUrl: row.licenseUrl ?? row.sourcePageUrl ?? undefined, approved: true },
    width: row.width,
    height: row.height,
    aspectRatio: Number((row.width / row.height).toFixed(6)),
    subject: queries,
    action: queries,
    palette: [],
    safetyFlags: [],
    previewKey: row.storageKey,
    storageKey: row.storageKey,
    provenance: row.sourceKind === "stock" ? "stock" : row.sourceKind === "uploaded" ? "upload" : "generated",
    rightsStatus: row.rightsStatus as StoryAssetRecord["rightsStatus"],
    faceStatus: "unknown",
  };
}

async function loadStory(id: string) {
  const video = await db.video.findUnique({ where: { id } });
  if (!video || video.format !== "story") return null;
  const scenes = parseScenes(video.scenes);
  const rows = await db.mediaAsset.findMany({ where: { videoId: id, organizationId: video.organizationId, kind: "image" }, orderBy: { createdAt: "asc" } });
  const assets = rows.map(assetFromRow).filter((row): row is StoryAssetRecord => row !== null);
  const briefs = directVisualStory(scenes.map((scene) => ({ id: scene.id ?? `s${scene.index}`, index: scene.index, narration: scene.narration, visualIntent: scene.visual ?? "" })), { topic: video.title ?? undefined, tone: "documentary" });
  return { video, briefs, assets };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id } = await ctx.params;
  const story = await loadStory(id);
  if (!story) return NextResponse.json({ error: "Scene Story video not found" }, { status: 404 });
  const reviews = buildSceneStoryAssetReview(story.briefs.shots, story.assets);
  return NextResponse.json({ scenes: reviews, workflow: "scene-story", source: "media-ledger", preservesNarration: true });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id } = await ctx.params;
  const story = await loadStory(id);
  if (!story) return NextResponse.json({ error: "Scene Story video not found" }, { status: 404 });
  const body = await req.json().catch(() => null) as { sceneId?: unknown; assetId?: unknown; action?: unknown; reason?: unknown } | null;
  const sceneId = typeof body?.sceneId === "string" ? body.sceneId : "";
  const assetId = typeof body?.assetId === "string" ? body.assetId : null;
  const action = body?.action === "replace" || body?.action === "approve" || body?.action === "decline" ? body.action : "select";
  const shot = story.briefs.shots.find((candidate) => candidate.sceneId === sceneId);
  if (!shot) return NextResponse.json({ error: "Unknown sceneId" }, { status: 404 });
  const current = buildSceneStoryAssetReview([shot], story.assets)[0];
  let selection: AssetSelection = current.selection;
  try {
    if (action === "decline") selection = declineStoryAsset(selection, typeof body?.reason === "string" ? body.reason : undefined);
    else if (!assetId) throw new Error("assetId is required for select, replace, and approve");
    else if (action === "replace") selection = replaceStoryAsset(selection, assetId, typeof body?.reason === "string" ? body.reason : "editor replacement", shot, story.assets);
    else if (action === "approve") selection = approveStoryAsset({ ...selection, assetId }, shot, story.assets);
    else selection = selectStoryAsset(selection, assetId, shot, story.assets);
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "asset selection rejected" }, { status: 400 }); }
  if (selection.status === "approved" || selection.status === "selected") {
    await db.sceneMediaDecision.create({ data: { organizationId: story.video.organizationId, videoId: id, sceneId, sceneIndex: shot.sceneIndex, status: selection.status === "approved" ? "approved" : action === "replace" ? "replaced" : "selected", assetId: selection.assetId as string, candidateJson: JSON.stringify(current.match.candidates), replacementReason: action === "replace" ? selection.reason : null, actor: auth.ctx.userId, lockState: selection.status === "approved" ? "locked" : "unlocked" } });
  }
  return NextResponse.json({ workflow: "scene-story", selection, narration: shot.narration, sceneId });
}
