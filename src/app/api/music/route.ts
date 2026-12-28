import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import {
  serializeTrack,
  seedMusicLibrary,
  ingestUploadedTrack,
  getMusicSettings,
  backfillLibraryRights,
  MAX_TRACK_BYTES,
} from "@/lib/ibismuh/music";
import { ORIGINAL_MUSIC_PROVIDERS } from "@/lib/ibismuh/studio-original-music";
import { errorText } from "@/lib/ibismuh/redact";
import {
  UploadConcurrencyError,
  UploadTooLargeError,
  enforceQuotaHeadroom,
  enforceRequestContentLength,
  enforceAudioMagicBytes,
  withUploadSlot,
} from "@/lib/ibismuh/upload-limits";

/**
 * GET — the music library + settings. Pure read: no side effects.
 *
 * Stage 1 (task T-1.14): the old GET auto-seeded the Ibismuh Studio-original beds
 * on first open (an ffmpeg-synthesis write hidden inside a read). Seeding is
 * now explicit: the client checks `needsSeed` and calls POST /api/music with
 * {action:"seed"} (Settings → Background Music also has a manual re-seed).
 */
export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const [rows, settings] = await Promise.all([
    db.musicTrack.findMany({ where:{OR:[{sourceProvider:null},{sourceProvider:{notIn:ORIGINAL_MUSIC_PROVIDERS}},{isActive:true}]}, orderBy: [{ isOriginal: "desc" }, { name: "asc" }] }),
    getMusicSettings(),
  ]);
  return NextResponse.json({
    tracks: rows.map(serializeTrack),
    settings,
    needsSeed: rows.length === 0,
  });
}

/**
 * POST — two actions:
 *   multipart (file + fields) → upload a licensed track with its metadata
 *   JSON {action:"seed"}       → re-synthesize the original library
 */
export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const contentType = req.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    // F-03 hardening wall (defect 7 closed): the content-length rejection
    // runs BEFORE the body is read — an oversized upload can never be fully
    // materialized (chunked requests fall through to the parsed-size wall).
    enforceRequestContentLength(req, MAX_TRACK_BYTES, "The track");
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0)
      return NextResponse.json({ error: "Attach an audio file in the 'file' field" }, { status: 400 });
    if (file.size > MAX_TRACK_BYTES)
      return NextResponse.json(
        { error: `Track exceeds the ${MAX_TRACK_BYTES / 1024 / 1024} MB limit` },
        { status: 413 }
      );

    const f = (k: string) => (form?.get(k) as string | null)?.trim() ?? "";
    const name = f("name") || file.name?.replace(/\.[^.]+$/, "") || "New track";
    const licenseType = f("licenseType");
    if (!licenseType)
      return NextResponse.json(
        { error: "License type is required — every track needs a license record" },
        { status: 400 }
      );
    const attributionRequired = f("attributionRequired") === "true";
    if (attributionRequired && !f("attributionText"))
      return NextResponse.json(
        { error: "Attribution-required licenses need the exact credit line to paste into your video description" },
        { status: 400 }
      );

    try {
      // Upload admission: quota headroom + the concurrency slot wrap the
      // (already pre-buffer) size wall; the container magic-byte gate runs
      // BEFORE the ingest chain's ffprobe pass (the F-03 layering — cheap
      // bytes-level walls first, the deep content validator second). The
      // bytes are read ONCE and shared by both walls.
      const bytes = Buffer.from(await file.arrayBuffer());
      enforceAudioMagicBytes(bytes, "That file");
      await enforceQuotaHeadroom(auth.ctx.organizationId, file.size, "The track");
      const track = await withUploadSlot(auth.ctx.organizationId, async () =>
        ingestUploadedTrack(bytes, {
          name,
          moods: f("moods"),
          genre: f("genre") || undefined,
          licenseType,
          sourceUrl: f("sourceUrl") || undefined,
          // V2.1 (defect 7b) — the DEFAULT flipped to non-permissive: a
          // commercial claim must be EXPLICITLY asserted, never assumed.
          // The ingest classifier still forces false on an unverified record.
          commercialUse: f("commercialUse") === "true",
          attributionRequired,
          attributionText: f("attributionText") || undefined,
          licenseEvidence: f("licenseEvidence") || undefined,
          contentIdNotes: f("contentIdNotes") || undefined,
          licenseUrl: f("licenseUrl") || undefined,
          licenseVersion: f("licenseVersion") || undefined,
          territory: f("territory") || undefined,
        }));
      return NextResponse.json({ track: serializeTrack(track) }, { status: 201 });
    } catch (err) {
      const message = errorText(err, "Upload failed");
      const status =
        err instanceof UploadTooLargeError ? 413 : err instanceof UploadConcurrencyError ? 429 : 400;
      return NextResponse.json({ error: message }, { status });
    }
  }

  const body = (await req.json().catch(() => ({}))) as { action?: string; force?: boolean };
  if (body.action === "seed") {
    const result = await seedMusicLibrary(Boolean(body.force));
    // V2.1 — the seed action also walks the library and backfills the rights
    // record for rows created before the five-category law existed (the
    // one-time migration lane; idempotent).
    const backfill = await backfillLibraryRights();
    return NextResponse.json({ ok: true, ...result, rightsBackfill: backfill });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
