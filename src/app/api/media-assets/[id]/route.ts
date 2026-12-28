import { readAuthoredSlideAsset } from "@/lib/ibismuh/authored-slide-assets";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import * as storage from "@/lib/ibismuh/storage";
import { createHash } from "node:crypto";
import { verifiedStoryVideo } from "@/lib/ibismuh/story-asset-catalog";
import { readVerifiedClassicStill } from "@/lib/ibismuh/classic-local-assets";
import { storyVideoResponse } from "@/lib/ibismuh/story-video-response";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  const row = await db.mediaAsset.findFirst({ where: { id: (await params).id, organizationId: orgId(), kind: { in: ["image", "video"] }, rightsStatus: { in: ["approved", "provider-licensed", "attribution-required"] } } });
  if (!row?.storageKey || (row.kind === "video" && !verifiedStoryVideo(row))) return NextResponse.json({ error: "asset not found" }, { status: 404 });
  // Newly introduced authored upload keys cannot use the less strict
  // historical thumbnail path (including the Classic selector).
  if(row.sourceKind==="uploaded"&&row.storageKey.startsWith("authored-slide-assets/")&&req.nextUrl.searchParams.get("authored")!=="1")
    return NextResponse.json({error:"Use the verified authored photo preview"}, {status:404});
  try {
    if(req.nextUrl.searchParams.get("authored")==="1"){
      const bytes=await readAuthoredSlideAsset(row);
      const type=row.storageKey.toLowerCase().endsWith(".png")?"image/png":row.storageKey.toLowerCase().endsWith(".webp")?"image/webp":"image/jpeg";
      return new NextResponse(new Uint8Array(bytes),{headers:{"Content-Type":type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    if(req.nextUrl.searchParams.get("classic")==="1"){
      const bytes=await readVerifiedClassicStill(row,false);
      const type=row.storageKey.toLowerCase().endsWith(".png")?"image/png":row.storageKey.toLowerCase().endsWith(".webp")?"image/webp":"image/jpeg";
      return new NextResponse(new Uint8Array(bytes),{headers:{"Content-Type":type,"Cache-Control":"private, no-store"}});
    }
    const bytes = await storage.get(row.storageKey); if (row.kind === "video") { if (bytes.length !== row.bytes || createHash("sha256").update(bytes).digest("hex") !== row.contentHash) return NextResponse.json({ error: "verified video bytes changed; review again" }, { status: 409 }); return storyVideoResponse(bytes, req.headers.get("range")); } const type = row.storageKey.toLowerCase().endsWith(".png") ? "image/png" : row.storageKey.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg"; return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" } }); } catch { return NextResponse.json({ error: "asset content is unavailable" }, { status: 404 }); }
}
