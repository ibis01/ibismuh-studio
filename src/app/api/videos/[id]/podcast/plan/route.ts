import { readEditorBrief, writePlannedGraphics } from "@/lib/ibismuh/editor-brief";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { videoDir } from "@/lib/ibismuh/ai";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { parseGraphicsProject, validateGraphicsDoc } from "@/lib/ibismuh/graphics/types";
import {
  PODCAST_WAVEFORM_BUCKETS,
  parsePodcastBrief,
  podcastGraphicsDoc,
  podcastQualityReceipt,
  podcastVideoScenes,
  compilePodcastPlan,
  assertPodcastPlanBudget,
  PodcastBriefError,
  type PodcastBrief,
} from "@/lib/ibismuh/podcast/grammar";
import { wavPeakBuckets } from "@/lib/ibismuh/podcast/waveform";
import { parseScenes, sceneWavFile } from "@/lib/ibismuh/story";

type Ctx = { params: Promise<{ id: string }> };

/**
 * S5 — the Podcast Engine's plan route (the engine's own surface; the
 * Gate-H registration touched NO existing route).
 *
 * GET  — the standing state + the receipt computed against the row's REAL
 *        audio: every turn whose scene WAV exists contributes its decoded
 *        peak buckets to the receipt's waveform coverage (the honest
 *        "how much of the wave is real" answer).
 *
 * POST — compile the creator's conversation into speaker turns and WRITE
 *        it: the Scene narrations ride video.scenes (the voiceover stage
 *        speaks them), the compiled GraphicsDoc rides video.graphicsDoc —
 *        with waveform bars for every turn whose REAL WAV exists at
 *        compile time (the bars ARE the audio; a turn without its WAV
 *        renders its speaker card without the wave, DECLARED). Re-compile
 *        after the voiceover stage lands the WAVs and the waves appear.
 *        The doc passes the ENGINE validator before any write; the
 *        advisory rev is the graphics envelope's law.
 */

const ASPECTS = ["16:9", "9:16", "1:1"] as const;
type Aspect = (typeof ASPECTS)[number];

function podcastLaneRow(video: { lane: string | null }): boolean {
  // The identity law (ADR 0004): the lane column wins; a legacy row with no
  // column is not a podcast row (the backfill labels story+graphics rows
  // graphics2d, never podcast).
  return video.lane === "podcast";
}

/** The REAL audio amplitudes for the plan's turns — decoded from the
 *  standing scene WAVs (the studio 48 kHz 16-bit PCM). A missing/unreadable
 *  WAV contributes NOTHING (the honesty law — the grammar renders no wave
 *  for that turn and the receipt declares it). */
function decodeWaveforms(videoId: string, scenes: Array<{ index: number }>): { byScene: Map<number, number[]>; readable: number } {
  const dir = videoDir(videoId);
  const byScene = new Map<number, number[]>();
  let readable = 0;
  for (const scene of scenes) {
    const wav = path.join(dir, sceneWavFile(scene.index));
    if (!fs.existsSync(wav)) continue;
    try {
      const buckets = wavPeakBuckets(fs.readFileSync(wav), PODCAST_WAVEFORM_BUCKETS);
      if (buckets && buckets.length === PODCAST_WAVEFORM_BUCKETS) {
        byScene.set(scene.index, buckets);
        readable++;
      }
    } catch {
      /* unreadable/odd file — the turn rides without its wave, declared */
    }
  }
  return { byScene, readable };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (!podcastLaneRow(video))
    return NextResponse.json(
      { error: "Not a podcast project — this surface owns the podcast lane" },
      { status: 400 }
    );

  const env = parseGraphicsProject(video.graphicsDoc);
  const scenes = parseScenes(video.scenes);
  const { readable } = decodeWaveforms(id, scenes);
  return NextResponse.json({
    editor: env ? readEditorBrief(video.graphicsDoc, "podcast", parsePodcastBrief) : null,
    doc: env?.doc ?? null,
    rev: env?.rev ?? 0,
    turns: scenes.length,
    waveformsReadable: readable,
    hasVideo: video.hasVideo,
    renderMode: video.renderMode,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: the handler + every derived write

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });
  if (!podcastLaneRow(video))
    return NextResponse.json(
      { error: "Not a podcast project — this surface owns the podcast lane" },
      { status: 400 }
    );

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body)
    return NextResponse.json({ error: "A request body is required" }, { status: 400 });

  let brief: PodcastBrief;
  try {
    brief = parsePodcastBrief(body.brief);
  } catch (err) {
    if (err instanceof PodcastBriefError)
      return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const aspect: Aspect = ASPECTS.includes(body.aspect as Aspect)
    ? (body.aspect as Aspect)
    : "16:9";

  // THE COMPILE (pure, deterministic) + the receipt.
  const plan = compilePodcastPlan(brief);
  assertPodcastPlanBudget(plan);

  // THE REAL AUDIO: the plan writes scenes with the SAME 1..N indices the
  // WAV layout uses, so a re-compile after the voiceover stage finds each
  // turn's WAV and decodes its REAL peak buckets (the bars ARE the audio).
  const scenesRows = podcastVideoScenes(plan);
  const decoded = decodeWaveforms(id, scenesRows);
  const waveformByTurn = new Map<string, number[]>();
  plan.turns.forEach((turn, i) => {
    const amps = decoded.byScene.get(i + 1);
    if (amps) waveformByTurn.set(turn.id, amps);
  });
  const receipt = podcastQualityReceipt(plan, waveformByTurn);
  const doc = podcastGraphicsDoc(plan, aspect, waveformByTurn);

  // THE ENGINE VALIDATOR — the doc must pass the graphics grammar's own
  // walls before any write (verbatim errors, no second vocabulary).
  const validated = validateGraphicsDoc(doc);
  if (validated.doc === null) {
    return NextResponse.json(
      { error: "the compiled podcast doc failed the graphics validator — an engine bug", errors: validated.errors },
      { status: 500 }
    );
  }

  // Older callers can omit the revision. Editors always send it, including
  // zero on first save. The conditional update also covers simultaneous requests.
  const current = parseGraphicsProject(video.graphicsDoc);
  const expected = current?.rev ?? 0;
  if (body.rev !== undefined && (!Number.isSafeInteger(body.rev) || Number(body.rev) < 0))
    return NextResponse.json({ error: "Invalid plan revision" }, { status: 400 });
  if (body.rev !== undefined && body.rev !== expected)
    return NextResponse.json({
      error: "This plan changed in another tab. Your edits are still here. Reload the saved plan before replacing it.",
      current: { rev: expected, doc: current?.doc ?? null },
    }, { status: 409 });

  const rev = (current?.rev ?? 0) + 1;
  const saved = await db.video.updateMany({
    where: { id, lane: video.lane, graphicsDoc: video.graphicsDoc },
    data: {
      scenes: JSON.stringify(scenesRows),
      graphicsDoc: writePlannedGraphics(rev, validated.doc, "podcast", aspect, brief),
      hasStoryboard: false, // the visualizer owns its frames — no storyboard art is painted
      hasVideo: false,
      videoDuration: null,
      error: null,
    },
  });

  if (saved.count !== 1)
    return NextResponse.json({ error: "The saved plan changed. Reload it before saving again." }, { status: 409 });

  // A content change stales the rendered artifacts (the house discipline).
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({
    rev,
    doc: validated.doc,
    warnings: validated.warnings,
    turns: plan.turns.length,
    waveformCoverage: receipt.waveform,
    receipt,
    // The next honest steps: the voiceover stage speaks the turns, THEN a
    // re-compile picks up the real WAVs' waves, then the render rides the
    // graphics lane untouched.
    next: ["voiceover", "recompile-waveforms", "render"],
  });
}
