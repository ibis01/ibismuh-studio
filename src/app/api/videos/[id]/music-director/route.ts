import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorText } from "@/lib/ibismuh/redact";
import {
  recommendForVideo,
  approveRecommendation,
  applyRecommendation,
  dismissRecommendation,
  latestRecommendation,
  type DirectorCandidate,
} from "@/lib/ibismuh/music-director";
import { isMusicMoodId } from "@/lib/ibismuh/music";
import { sceneWavFile } from "@/lib/ibismuh/story";
import { videoDir } from "@/lib/ibismuh/ai";
import fs from "fs";
import path from "path";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Music Director V2 — the recommend → approve → apply surface.
 *
 * THE LAW: the Director recommends (ranked, evidence-backed); a HUMAN
 * approves (explicit, named, timestamped — with rights RE-VERIFIED at
 * approval time); only an approval applies (pins the approved track onto
 * the video row). No silent substitution anywhere in the chain.
 *
 * GET    — the video's latest recommendation record.
 * POST   — { action: "recommend" }            → rank + persist (no render effect)
 *          { action: "approve", trackId }     → verify rights NOW, stamp the approval
 *          { action: "apply" }                → pin the approved track (approved records only)
 *          { action: "dismiss" }              → retire the record
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const record = await latestRecommendation(id);
  if (!record) return NextResponse.json({ record: null, candidates: [] });
  return NextResponse.json({
    record: {
      ...record,
      candidatesJson: undefined,
    },
    candidates: JSON.parse(record.candidatesJson || "[]") as DirectorCandidate[],
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    trackId?: string;
    moodId?: string | null;
    monetized?: boolean;
  };

  try {
    if (body.action === "recommend") {
      // The context the ranking runs against: the requested mood ?? the
      // video row's mood ?? auto; the narration length for loop-fit.
      const moodId = body.moodId && isMusicMoodId(body.moodId)
        ? body.moodId
        : video.musicMood && isMusicMoodId(video.musicMood)
          ? video.musicMood
          : null;
      const audioDurationSec = await narrationDuration(id);
      const { record, candidates } = await recommendForVideo({
        videoId: id,
        moodId,
        niche: video.niche,
        audioDurationSec,
        monetized: body.monetized === true,
      });
      return NextResponse.json({
        record: { ...record, candidatesJson: undefined },
        candidates,
      }, { status: 201 });
    }

    if (body.action === "approve") {
      if (!body.trackId) return NextResponse.json({ error: "approve needs a trackId" }, { status: 400 });
      const latest = await latestRecommendation(id);
      if (!latest) return NextResponse.json({ error: "No recommendation to approve — run the Director first" }, { status: 404 });
      const { record, evidence } = await approveRecommendation(latest.id, body.trackId, auth.ctx.userId);
      return NextResponse.json({
        record: { ...record, candidatesJson: undefined },
        evidence,
      });
    }

    if (body.action === "apply") {
      const latest = await latestRecommendation(id);
      if (!latest) return NextResponse.json({ error: "No recommendation to apply" }, { status: 404 });
      const { record, appliedTrackId } = await applyRecommendation(latest.id, {
        id: video.id,
        musicTrackId: video.musicTrackId,
      });
      await db.activity.create({
        data: {
          organizationId: video.organizationId,
          userId: auth.ctx.userId,
          videoId: video.id,
          stage: "director",
          message: `Music Director: approved track applied to this video (track ${appliedTrackId})`,
        },
      });
      return NextResponse.json({ record: { ...record, candidatesJson: undefined }, appliedTrackId });
    }

    if (body.action === "dismiss") {
      const latest = await latestRecommendation(id);
      if (!latest) return NextResponse.json({ error: "No recommendation to dismiss" }, { status: 404 });
      const record = await dismissRecommendation(latest.id);
      return NextResponse.json({ record: { ...record, candidatesJson: undefined } });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    // Approval/apply refusals are CLIENT-FIXABLE states (unverified record,
    // missing file, wrong lifecycle) — a 409 with the honest reason, never a
    // silent fallback.
    return NextResponse.json({ error: errorText(err, "The Music Director refused") }, { status: 409 });
  }
}

/** The narration timeline length (the same WAVs the mixer reads) — null
 *  when no voiceover exists yet (loop-fit scores the 60s default). */
async function narrationDuration(videoId: string): Promise<number | null> {
  try {
    const dir = videoDir(videoId);
    const wav = path.join(dir, sceneWavFile(1));
    if (!fs.existsSync(wav)) return null;
    const { execFile } = await import("child_process");
    const { promisify } = await import("util");
    const { stdout } = await promisify(execFile)(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "json", wav],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const d = Number((JSON.parse(stdout.toString()) as { format?: { duration?: string } }).format?.duration ?? 0);
    return d > 0 ? d : null;
  } catch {
    return null;
  }
}

export const dynamic = "force-dynamic";
