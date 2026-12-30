// POST /api/videos/[id]/studio/voice — S8: the narrator pick.
//
// The last creative decision the studio couldn't make from its own walls:
// WHO narrates. Until S8 the voice lived only on the video row — set at
// creation, changeable through the settings PUT, whose invalidation nukes
// every voice-keyed artifact and resets hasVoiceover, so the voiceover
// stage has to re-run and a fresh assembly rebuilds the doc from scratch.
// This route is the surgical counterpart: it re-reads every scene with the
// NEW voice, re-derives every doc window from the fresh reads (each scene's
// creative fields survive — the same applyRevoiceToDoc the transcript lane
// uses), rebuilds the merged voiceover.wav, and drops only the rendered
// artifacts that are genuinely stale.
//
// Gate order (each layer can only refuse, never select):
//   auth → 404 → zod shape (voiceSwapSchema) → speakable catalog
//   (resolvePreviewVoice — the same truth every voice picker uses) → the
//   orchestrator's pipeline guards → the swap.
//
// Failure posture: like the voiceover stage, per-scene WAVs land one at a
// time and the row only moves on FULL success — a mid-swap TTS failure
// leaves the row honest (old voice) and the next attempt re-reads every
// scene again, healing any partial state.
//
// Response: { timeline, sceneOrder, activity, wavDurations, voice } — the
// studio swaps its doc in whole (history resets: a row mutation is not
// doc-undoable), refreshes its audio pools, and the parent re-fetches the
// row so the picker shows the new narrator.

import { isLegacyDirectSelection } from "@/lib/ibismuh/legacy-voice-selection";
import { checkLegacyRowVoice,legacyVoiceStageBusy } from "@/lib/ibismuh/legacy-local-voice";
import { LocalNarrationError } from "@/lib/ibismuh/providers/story-local-tts";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseJson, voiceSwapSchema, ApiValidationError } from "@/lib/ibismuh/validation";
import { performVoiceSwap, sceneWavDurations } from "@/lib/ibismuh/clip-ops";
import { parseScenes } from "@/lib/ibismuh/story";
import { resolvePreviewVoice } from "@/lib/ibismuh/voice-preview";
import { parseTimeline, serializeTimeline, guardTimelineOverwrite, TIMELINE_OVERWRITE_ERROR } from "@/lib/ibismuh/timeline";
import { commitSceneChanges } from "@/lib/ibismuh/scene-revisions";
import { videoDir } from "@/lib/ibismuh/ai";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  // S87 slice 1 — the overwrite guard, BEFORE the op's asset work: an
  // unknown-stamp stored doc is a newer build's doc, and this op saves the
  // row + doc in ONE update — so the whole op is refused (a re-voice must
  // never spend paid TTS into a write that would clobber it).
  const guard = guardTimelineOverwrite(video.timeline);
  if (guard.blocked)
    return NextResponse.json({ error: TIMELINE_OVERWRITE_ERROR }, { status: 409 });

  let body;
  try {
    body = await parseJson(req, voiceSwapSchema);
  } catch (err) {
    if (err instanceof ApiValidationError)
      return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  // Catalog truth: the same resolver every voice picker + the preview route
  // use. A hostile or foreign id dies here — before any artifact work.
  const local=isLegacyDirectSelection(body.voice);
  if(local){
    try{
      if(video.authoredSlideDeckJson!=null)throw new LocalNarrationError("Use the authored Slides narrator selection",400);
      await checkLegacyRowVoice({...video,voice:body.voice});
      if(await legacyVoiceStageBusy(id))throw new LocalNarrationError("Wait for the current voiceover or render job",409);
    }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Local voice unavailable"},{status:e instanceof LocalNarrationError?e.status:400});}
  }
  const resolved = local?null:await resolvePreviewVoice(body.voice);
  if (resolved && !resolved.known) {
    return NextResponse.json(
      { error: `Voice "${body.voice}" is not in your speakable catalog` },
      { status: 400 }
    );
  }
  if (resolved && resolved.config.provider !== "zai" && !resolved.config.apiKey?.trim()) {
    return NextResponse.json(
      {
        error: `No API key set for the ${resolved.config.provider} voiceover provider (Settings → AI Providers)`,
      },
      { status: 400 }
    );
  }

  // performVoiceSwap validates the pipeline prerequisites (story format,
  // tts source, voiceover exists, doc exists, voice differs) and does the
  // asset work; every failure it throws carries a readable message.
  //
  // S112 — the swap re-derives every doc window from the fresh reads, so
  // every scene whose union slice moved (all of them, normally) records a
  // structural revision; the narration TEXT is unchanged, and approved
  // visual work is untouched by construction.
  const beforeScenes = parseScenes(video.scenes);
  const beforeDoc = parseTimeline(video.timeline);
  let result;
  try {
    const beforePublish=local?async()=>{
      if(req.signal.aborted)throw new LocalNarrationError("Local voice change cancelled",499);
      const fresh=await db.video.findUnique({where:{id}});
      if(!fresh||fresh.timeline!==video.timeline||fresh.scenes!==video.scenes||fresh.voice!==video.voice||fresh.ttsSpeed!==video.ttsSpeed||fresh.script!==video.script||fresh.lane!==video.lane||fresh.renderMode!==video.renderMode||fresh.characterId!==video.characterId||fresh.shotList!==video.shotList||fresh.directorState!==video.directorState||await legacyVoiceStageBusy(id))throw new LocalNarrationError("Video changed during local voice generation; review and retry",409);
    }:undefined;
    result = await performVoiceSwap(video, resolved?.voice??body.voice,{regenerateLocal:body.regenerateLocal,signal:req.signal,beforePublish});
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Voice swap failed" },
      { status: err instanceof LocalNarrationError?err.status:400 }
    );
  }

  const commit = await commitSceneChanges({
    video,
    beforeScenes,
    beforeDoc,
    afterScenes: result.rowScenes,
    afterDoc: result.timeline,
    kind: "structural",
    origin: "voice-swap",
    userId: auth.ctx.userId,
    rowUpdate: {
      voice: result.voice,
      ...(local?{hasVideo:false,hasPreview:false,hasShort:false,shortDuration:null,shortScene:null,openingVoiceApprovedAt:null}:{}),
      ...(result.audioDuration !== null ? { audioDuration: result.audioDuration } : {}),
    },
    timeline: serializeTimeline(result.timeline),
  });

  return NextResponse.json({
    timeline: result.timeline,
    sceneOrder: result.sceneOrder,
    activity: result.activity,
    voice: result.voice,
    wavDurations: sceneWavDurations(
      videoDir(id),
      commit.scenes.map((s) => s.index)
    ),
  });
}
