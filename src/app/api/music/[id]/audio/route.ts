import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { deliverMedia } from "@/lib/ibismuh/media-delivery";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET — stream the track for preview (private, auth-gated by middleware).
 *
 * S188 — delivered through THE ONE MEDIA-DELIVERY LAW: the pre-S188 shape
 * advertised `Accept-Ranges: bytes` but never parsed the header (every seek
 * re-downloaded the whole track), and read through a raw fs path that the
 * s3 driver's object mirror cannot serve. Now: s3 → presigned 302, local →
 * real 206/416 byte-range streaming — and the tenant check still happens
 * HERE, before any key is touched.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  // Scoped lookup FIRST — the uploads/_music file is only streamed after the
  // row is proven to belong to the caller's organization.
  const track = await db.musicTrack.findUnique({ where: { id } });
  if (!track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  // The storage key (relative to UPLOAD_ROOT — trackAbsolutePath's law); the
  // s3 mirror carries the same key layout.
  const delivered = await deliverMedia(req, track.filePath, {
    contentType: track.filePath.endsWith(".flac") ? "audio/flac" : "audio/wav",
    cacheControl: "private, max-age=86400",
  });
  if (!delivered)
    return NextResponse.json({ error: "Audio file missing — re-seed the library" }, { status: 410 });
  return delivered;
}
