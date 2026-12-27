// /api/assets/:id — serve asset bytes from db/assets/<storageKey>.
// Content-Type by kind, immutable cache headers (content-hash addressed),
// tenant-checked, 404 when the row or the bytes are missing.

import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { get as getStorage } from "@/lib/ibismuh/storage";
import { db } from "@/lib/ibismuh/tenant-db";
import { errorResponse, safeAssetPath } from "@/lib/ibismuh/dto-mappers";
import { orgId } from "@/lib/ibismuh/tenant";
import { requireUser } from "@/lib/ibismuh/tenant";
import { verifiedStoryVideo, storyVideoAllowedForPolicy } from "@/lib/ibismuh/story-asset-catalog";
import { storyVideoResponse } from "@/lib/ibismuh/story-video-response";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  // The audit's F-2: the projects/assets lane admits through the SAME gate
  // every content lane uses — signature-only middleware checks never
  // replace the route-level guard (revoked sessions, bearers of any org,
  // and the shared rate limiter all live here).
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: orgId() + the tenant-db query guard

  try {
    const { id } = await params;
    const row = await db.assetRecord.findFirst({ where: { id, organizationId: orgId() } });
    if (!row) return NextResponse.json({ error: "asset not found" }, { status: 404 });

    const reused = row.sourceKind === "reused" && (row.kind === "image" || row.kind === "video");
    if (row.kind === "video" && !reused) return NextResponse.json({ error: "unsupported video asset binding" }, { status: 404 });
    let bytes: Buffer;
    try {
      if (reused) {
        // The Story binding stores the reusable library key, not a copied
        // legacy file. Require the same tenant, rights and pinned content hash
        // before serving the exact bytes the renderer reads.
        const library = await db.mediaAsset.findFirst({ where: { organizationId: orgId(), kind: row.kind, storageKey: row.storageKey, OR: [{ videoId: null }, { videoId: row.projectId }], contentHash: row.contentHash, rightsStatus: { in: ["approved", "provider-licensed", "attribution-required"] }, verificationStatus: "pass" } });
        if (!library || (row.kind === "video" && (!verifiedStoryVideo(library) || library.durationMs !== row.durationMs))) return NextResponse.json({ error: "reused media is no longer available or approved" }, { status: 404 });
        if (row.kind === "video") {
          const project = await db.studioProject.findFirst({ where: { id: row.projectId, organizationId: orgId() }, select: { lane: true, briefJson: true } });
          let islamicHistory = true;
          try { islamicHistory = JSON.parse(project?.briefJson ?? "{}").contentPolicy === "islamic-history"; } catch { /* fail closed */ }
          if (!project || project.lane !== "story" || !storyVideoAllowedForPolicy(library, islamicHistory)) return NextResponse.json({ error: "stock video is no longer eligible for the scene policy" }, { status: 404 });
        }
        bytes = await getStorage(row.storageKey);
        if (createHash("sha256").update(bytes).digest("hex") !== row.contentHash) return NextResponse.json({ error: "reused media content changed; review again" }, { status: 409 });
        if (row.kind === "video" && bytes.length !== library.bytes) return NextResponse.json({ error: "reused video size changed; review again" }, { status: 409 });
      } else {
        bytes = await readFile(safeAssetPath(row.storageKey));
      }
    } catch {
      return NextResponse.json({ error: "asset bytes are unavailable" }, { status: 404 });
    }

    if (row.kind === "video") return storyVideoResponse(bytes, req.headers.get("range"));

    // Content-Type: audio is WAV; images follow the REAL stored extension
    // (the provider emits PNG or JPEG per call — the extension is truth).
    const isAudio = row.kind === "audio";
    const mime = isAudio
      ? "audio/wav"
      : /\.jpe?g$/i.test(row.storageKey)
        ? "image/jpeg"
        : /\.webp$/i.test(row.storageKey) ? "image/webp" : "image/png";

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": reused ? "private, no-store" : "public, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
