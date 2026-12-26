import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import * as storage from "@/lib/ibismuh/storage";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(req); if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status }); auth.enter();
  const row = await db.mediaAsset.findFirst({ where: { id: (await params).id, organizationId: orgId(), kind: "image", rightsStatus: { in: ["approved", "provider-licensed", "attribution-required"] } } });
  if (!row?.storageKey) return NextResponse.json({ error: "asset not found" }, { status: 404 });
  try { const bytes = await storage.get(row.storageKey); const type = row.storageKey.toLowerCase().endsWith(".png") ? "image/png" : row.storageKey.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg"; return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" } }); } catch { return NextResponse.json({ error: "asset content is unavailable" }, { status: 404 }); }
}
