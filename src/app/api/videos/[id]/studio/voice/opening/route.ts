// POST /api/videos/[id]/studio/voice/opening — Programme V, Section 8: the
// introduction system's voice lane.
//
// The scene-1 (hook) read is the intro narration: the Voice Director gives
// it the OPENING directive (the style's hook emotion + rate), and this
// route is where the user PREVIEWS it, REGENERATES it, adjusts its speed,
// and APPROVES it — independently of the body. Pronunciation edits ride
// the existing /api/voices/pronunciations surface (the synthesis choke
// point applies them here automatically).
//
// Actions:
//   preview     — synthesize the hook read with the opening directive and
//                 return the WAV. NO state changes, NO file writes.
//   regenerate  — a fresh take: scene-01.wav re-read with the directive
//                 (chunked + aiCall, the same durability contract as the
//                 voiceover stage), published through the driver, the doc
//                 window re-derived from the fresh read (applyRevoiceToDoc),
//                 the merged voiceover rebuilt (syncVoiceover), the commit
//                 recorded (scene revisions, origin "opening-voiceover").
//                 A prior approval is CLEARED — a new take is not the take
//                 that was approved.
//   approve     — record the independent approval (openingVoiceApprovedAt).
//
// Voice identity: the intro uses the video's narrator — ONE voice per
// production is the long-form law. Auditioning OTHER voices happens in the
// Voice Library (per-voice, no commitment); changing the narrator for the
// whole production is the voiceSwap surface. This route never silently
// substitutes a different voice for the intro read.

import { isLegacyDirectSelection,LOCAL_REPLACEMENT_REFUSAL,canMutateLegacyLocal } from "@/lib/ibismuh/legacy-voice-selection";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseJson, ApiValidationError } from "@/lib/ibismuh/validation";
import { z } from "zod";
import { parseScenes, sceneWavFile } from "@/lib/ibismuh/story";
import { parseTimeline, serializeTimeline, guardTimelineOverwrite, TIMELINE_OVERWRITE_ERROR } from "@/lib/ibismuh/timeline";
import { applyRevoiceToDoc, syncVoiceover } from "@/lib/ibismuh/clip-ops";
import { commitSceneChanges } from "@/lib/ibismuh/scene-revisions";
import { videoDir, splitForTts } from "@/lib/ibismuh/ai";
import { mergeWavs, wavDurationSec } from "@/lib/ibismuh/wav";
import * as storage from "@/lib/ibismuh/storage";
import { ttsSynthesize } from "@/lib/ibismuh/providers/tts";
import { aiCall } from "@/lib/ibismuh/budget";
import { styleForTone, NARRATION_STYLE_SPECS, type NarrationStyle } from "@/lib/ibismuh/voice-director";
import { readSegmentReceipts } from "@/lib/ibismuh/voice-segments";
import fs from "node:fs";
import path from "node:path";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const openingSchema = z.object({
  action: z.enum(["preview", "regenerate", "approve"]),
  /** Speed multiplier for the PREVIEW (or the regen take) — clamped like
   *  the voiceover stage. Absent → the directive's own rate. */
  speed: z.number().min(0.5).max(1.6).optional(),
  /** An optional narration edit riding the regen (the user tweaks the
   *  hook line, then re-reads it). Empty/absent = the row's narration. */
  narration: z.string().trim().max(4000).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

/** The scene-1 opening directive from the video's tone-mapped style. */
function openingDirectiveFor(tone: string | null | undefined) {
  const style: NarrationStyle = styleForTone(tone);
  const spec = NARRATION_STYLE_SPECS[style];
  return {
    style,
    emotion: spec.openingEmotion,
    rate: spec.openingRate,
    instructions: `${spec.deliveryNotes} This is the HOOK — the first five seconds; land it with energy and do not rush it.`,
    deliveryNotes: spec.deliveryNotes,
  };
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + commit closures

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if(isLegacyDirectSelection(video.voice))return NextResponse.json({error:canMutateLegacyLocal(auth.ctx.role)?LOCAL_REPLACEMENT_REFUSAL:"Editor permission required"},{status:canMutateLegacyLocal(auth.ctx.role)?409:403});
  if (video.format !== "story") {
    return NextResponse.json(
      { error: "The opening lane is a scene-format surface — classic videos voiceover as one read" },
      { status: 400 },
    );
  }
  if (video.voiceSource !== "tts") {
    return NextResponse.json(
      { error: "This video uses custom audio — the opening read rides the voiceover stage, not TTS" },
      { status: 400 },
    );
  }

  // The overwrite guard, BEFORE any asset work — the same law the voiceSwap
  // route enforces (a new take must never spend into a clobbered write).
  const guard = guardTimelineOverwrite(video.timeline);
  if (guard.blocked) {
    return NextResponse.json({ error: TIMELINE_OVERWRITE_ERROR }, { status: 409 });
  }

  let body;
  try {
    body = await parseJson(req, openingSchema);
  } catch (err) {
    if (err instanceof ApiValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  const scenes = parseScenes(video.scenes);
  if (scenes.length === 0) {
    return NextResponse.json({ error: "No scenes — generate the script first" }, { status: 400 });
  }
  const scene1 = scenes.find((s) => s.index === 1) ?? scenes[0];
  const narration = (body.narration?.trim() || scene1.narration).trim();
  if (!narration) {
    return NextResponse.json({ error: "Scene 1 has no narration to speak" }, { status: 400 });
  }
  const directive = openingDirectiveFor(video.tone);
  const speed = Math.min(1.6, Math.max(0.5, video.ttsSpeed * directive.rate * (body.speed ?? 1)));

  if (body.action === "preview") {
    try {
      const wav = await aiCall(
        "tts",
        `opening preview (${narration.length} chars)`,
        () =>
          ttsSynthesize({
            input: narration,
            voice: video.voice,
            speed,
            emotion: directive.emotion !== "neutral" ? directive.emotion : undefined,
            instructions: directive.instructions,
          }),
        { attempts: 2, baseDelayMs: 4000 },
      );
      return new NextResponse(new Uint8Array(wav), {
        headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
    }
  }

  if (body.action === "approve") {
    const updated = await db.video.update({
      where: { id: video.id },
      data: { openingVoiceApprovedAt: new Date() },
      select: { openingVoiceApprovedAt: true },
    });
    return NextResponse.json({
      opening: {
        sceneIndex: scene1.index,
        narration,
        style: directive.style,
        emotion: directive.emotion,
        rate: directive.rate,
        voice: video.voice,
        approvedAt: updated.openingVoiceApprovedAt,
      },
      activity: "Opening narration approved — the intro read is locked in independently of the body.",
    });
  }

  // ---------- regenerate ----------
  const dir = videoDir(video.id);
  const chunks = splitForTts(narration);
  if (chunks.length === 0) {
    return NextResponse.json({ error: "The narration chunks to nothing speakable" }, { status: 400 });
  }
  const buffers: Buffer[] = [];
  for (const [j, chunk] of chunks.entries()) {
    if (j > 0) await sleep(2000); // the stage's chunk pacing
    const buffer = await aiCall(
      "tts",
      `scene ${scene1.index} tts (${chunk.length} chars)`,
      () =>
        ttsSynthesize({
          input: chunk,
          voice: video.voice,
          speed,
          emotion: directive.emotion !== "neutral" ? directive.emotion : undefined,
          instructions: directive.instructions,
        }),
      { attempts: 6, baseDelayMs: 8000 },
    );
    if (buffer.length < 44) {
      return NextResponse.json({ error: `The opening read returned empty audio (chunk ${j})` }, { status: 502 });
    }
    buffers.push(buffer);
  }
  const merged = mergeWavs(buffers);
  const wavPath = path.join(dir, sceneWavFile(scene1.index));
  fs.writeFileSync(wavPath, merged.buffer);
  // The stage's durability contract: publish the fresh read through the
  // driver so every machine (and the next render) reads the new take.
  try {
    await storage.put(`${video.id}/${sceneWavFile(scene1.index)}`, merged.buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `The fresh opening read could not be published to storage — ${message.slice(0, 160)}` },
      { status: 502 },
    );
  }

  const beforeDoc = parseTimeline(video.timeline);
  const doc = parseTimeline(video.timeline);
  if (!doc) {
    return NextResponse.json({ error: "Assemble the timeline first — the opening lane re-derives the doc window" }, { status: 400 });
  }
  const wavDur = wavDurationSec(merged.buffer);
  const nextDoc = applyRevoiceToDoc(doc, scene1.index, narration, wavDur);
  const mergedTotal = await syncVoiceover(video.id, dir, scenes);

  // A new take invalidates a prior approval — the row moves honestly.
  const updated = await db.video.update({
    where: { id: video.id },
    data: {
      scenes: JSON.stringify(scenes.map((s) => (s.index === scene1.index ? { ...s, narration } : s))),
      audioDuration: mergedTotal ?? video.audioDuration,
      openingVoiceApprovedAt: null,
    },
    select: { openingVoiceApprovedAt: true },
  });

  await commitSceneChanges({
    video,
    beforeScenes: scenes,
    beforeDoc,
    afterScenes: scenes.map((s) => (s.index === scene1.index ? { ...s, narration } : s)),
    afterDoc: nextDoc,
    kind: "edit",
    origin: "opening-voiceover",
    userId: auth.ctx.userId,
    timeline: serializeTimeline(nextDoc),
    note: "opening narration regenerated with the Voice Director's hook directive",
  });

  const receipts = await readSegmentReceipts(video.id);

  return NextResponse.json({
    timeline: nextDoc,
    activity: `Opening narration re-read (${video.voice}, ${speed.toFixed(2)}x · ${directive.style} hook direction) — approval reset; preview and approve the new take.`,
    opening: {
      sceneIndex: scene1.index,
      narration,
      style: directive.style,
      emotion: directive.emotion,
      rate: directive.rate,
      voice: video.voice,
      durationSec: Math.round(wavDur * 100) / 100,
      approvedAt: updated.openingVoiceApprovedAt,
      segment: receipts ? receipts.segments.find((s) => s.sceneIndex === scene1.index) ?? null : null,
    },
    transition: {
      intoSceneIndex: scenes.find((s) => s.index !== scene1.index)?.index ?? null,
      note: "The hook read carries the style's opening rate; scene 2 rides the body emotion — the hand-off pause is the stage's scene pacing.",
    },
  });
}
