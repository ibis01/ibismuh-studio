import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { serializeTrack, trackAbsolutePath, backfillTrackRights } from "@/lib/ibismuh/music";

import { ORIGINAL_MUSIC_PROVIDER } from "@/lib/ibismuh/studio-original-music";
import { remove } from "@/lib/ibismuh/storage";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH — rename, retag, toggle active, or edit the license record. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  const track = await db.musicTrack.findUnique({ where: { id } });
  if (!track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if(track.sourceProvider===ORIGINAL_MUSIC_PROVIDER){
    if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403});
    if(Object.keys(body).length!==1||body.isActive!==false)return NextResponse.json({error:"Original composition metadata is immutable; activate through workshop approval."},{status:409});
    return NextResponse.json({track:serializeTrack(await db.musicTrack.update({where:{id},data:{isActive:false}}))});
  }
  const data: Record<string, string | boolean | null> = {};

  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 80);
  if (typeof body.moods === "string") data.moods = body.moods.slice(0, 200);
  if (typeof body.genre === "string") data.genre = body.genre.slice(0, 60);
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;
  if (typeof body.licenseType === "string" && body.licenseType.trim())
    data.licenseType = body.licenseType.trim().slice(0, 80);
  if (typeof body.sourceUrl === "string") data.sourceUrl = body.sourceUrl.slice(0, 300) || null;
  if (typeof body.commercialUse === "boolean") data.commercialUse = body.commercialUse;
  if (typeof body.attributionRequired === "boolean") data.attributionRequired = body.attributionRequired;
  if (typeof body.attributionText === "string") data.attributionText = body.attributionText.slice(0, 300) || null;
  if (typeof body.licenseEvidence === "string") data.licenseEvidence = body.licenseEvidence.slice(0, 300) || null;
  if (typeof body.contentIdNotes === "string") data.contentIdNotes = body.contentIdNotes.slice(0, 300) || null;
  // V2.1 — the rights record additions. A client-supplied licenseCategory is
  // deliberately NOT accepted: the category is COMPUTED from the evidence
  // record (the classify law — nobody talks their track into a better
  // category through the API).
  if (typeof body.licenseUrl === "string") data.licenseUrl = body.licenseUrl.slice(0, 300) || null;
  if (typeof body.licenseVersion === "string") data.licenseVersion = body.licenseVersion.slice(0, 60) || null;
  if (typeof body.territory === "string" && body.territory.trim()) data.territory = body.territory.trim().slice(0, 100);

  const updated = await db.musicTrack.update({ where: { id }, data });
  // The evidence record changed — the classification re-runs on the merged
  // row (an edit can complete OR break the record; E rows stay forced
  // non-commercial either way).
  const reclassified = await backfillTrackRights(updated.id);
  return NextResponse.json({ track: serializeTrack(reclassified ?? updated) });
}

/** DELETE — remove a track: DB row + file (originals can be re-synthesized). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  // Scoped lookup FIRST — the uploads/_music file is only removed after the
  // row is proven to belong to the caller's organization.
  const track = await db.musicTrack.findUnique({ where: { id } });
  if (!track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  if(track.sourceProvider===ORIGINAL_MUSIC_PROVIDER){
    if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403});
    if(await db.job.findFirst({where:{kind:"studio-original-music",entityId:id,status:{in:["pending","running"]}}}))return NextResponse.json({error:"Wait for composition request to finish"},{status:409});
  }

  // The composite (musicTrackId, organizationId) foreign key is NoAction —
  // detach this organization's videos FIRST (explicit SetNull semantics).
  await db.$transaction([
    db.video.updateMany({ where: { musicTrackId: id }, data: { musicTrackId: null } }),
    db.musicTrack.delete({ where: { id } }),
  ]);
  // Storage seam (T-3.7): system asset — delete through the driver.
  await remove(track.filePath).catch(() => {});
  const abs = trackAbsolutePath(track);
  if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });

  return NextResponse.json({ ok: true });
}
