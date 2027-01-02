import {draftCreationRefusal} from "@/lib/ibismuh/personal-creation-draft-submission";
import { isLegacyDirectSelection,LOCAL_REPLACEMENT_REFUSAL,canMutateLegacyLocal } from "@/lib/ibismuh/legacy-voice-selection";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { latestStatsMap } from "@/lib/ibismuh/analytics";
import { serializeVideo, VIDEO_LIST_SELECT } from "@/lib/ibismuh/serialize";
import { startJob } from "@/lib/ibismuh/jobs";
import { runScriptJob } from "@/lib/ibismuh/script-job";
import { FORMATS, RENDER_MODES, type VideoDTO } from "@/lib/ibismuh/types";
import { isVideoType, resolveLane } from "@/lib/ibismuh/video-lanes";
import { TRANSITIONS, sanitizeTransitionDuration } from "@/lib/ibismuh/transitions";
import { isDuckIntensity } from "@/lib/ibismuh/audiomix";
import { isOriginalMusicProvider } from "@/lib/ibismuh/original-music-recipe";
import { isMusicMoodId } from "@/lib/ibismuh/music";
import { errorText } from "@/lib/ibismuh/redact";
import { commitSceneChanges } from "@/lib/ibismuh/scene-revisions";
import { reviewedWhiteboardPlan, reviewedWhiteboardBinding, reviewedWhiteboardVisualReadiness } from "@/lib/ibismuh/whiteboard/reviewed-topic-plan";
import { TopicEvidenceError } from "@/lib/ibismuh/topic-evidence";
import { initialWorkflowState, recordRun, computeDependencyFingerprint, WB_WORKFLOW_STAGES, WB_WORKFLOW_SCHEMA_VERSION, type WbWorkflowStage, type WbRevisionLogEntry } from "@/lib/ibismuh/whiteboard/workflow";
import { parseJsonBody, videoCreateSchema } from "@/lib/ibismuh/api-schemas";

const TRANSITION_IDS = new Set<string>(TRANSITIONS.map((t) => t.id));

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { searchParams } = req.nextUrl;
  const status = searchParams.get("status");
  const limit = Math.min(Number(searchParams.get("limit") ?? 100), 200);

  // Logical-project library; exclude history before filters/pagination.
  const where={...(status&&status!=="all"?{status}:{}),OR:[{authoredSlideRootId:null},{authoredSlideCurrentRootId:{not:null}}]};
  // tenant-db injects organizationId into every query below — the caller only
  // ever sees their own organization's videos.
  // F-8 (the audit's P2): the list projects the slim VIDEO_LIST_SELECT — the
  // megabyte-class doc columns (whiteboardProject, graphicsDoc, renderManifest,
  // shotList, …) never ride the list payload again; payload now scales with
  // DTO size, not document size. Detail endpoints keep their full reads.
  const videos = await db.video.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: VIDEO_LIST_SELECT,
  });

  // Latest synced YouTube performance per video (Phase 5) — one query.
  const stats = await latestStatsMap(videos.map((v) => v.id));

  return NextResponse.json({
    videos: await Promise.all(
      videos.map((v) =>
        serializeVideo(v, v.channel?.name, { stats: stats.get(v.id) ?? null })
      )
    ),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  try {
    // Shared Zod admission (Phase 5): malformed values (NaN, Infinity,
    // absurd lengths, unknown formats/render modes, malformed ids) are
    // rejected BEFORE any downstream coercion — the old path silently
    // defaulted unknown formats and clamped NaN.
    const parsed = await parseJsonBody(req, videoCreateSchema);
    if (!parsed.ok)
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    const body: Record<string, unknown> = parsed.data as Record<string, unknown>;
    const draftRefusal=await draftCreationRefusal(req,"video",body);if(draftRefusal)return draftRefusal;
    const topic = String(body.topic ?? "").trim();
    if (!topic)
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    if (topic.length > 300)
      return NextResponse.json({ error: "Topic too long" }, { status: 400 });

    // Optional custom script — when provided (non-empty), Auto-Pilot skips
    // AI generation and stores the user's text verbatim. Classic format only;
    // story format needs AI scene-splitting (we'd lose scene art prompts
    // otherwise) so it falls back to AI generation even if a script is sent.
    //
    // GUARD: a custom script must be ANALYZED + APPROVED first. The client
    // runs POST /api/videos/analyze-script, shows the verdict, and only
    // re-submits here with `approved: true` once the user accepts. This
    // catches quality / TTS / sensitive-content issues before we burn a
    // 30-minute render pipeline on a script that would fail at the end.
    const customScript =
      typeof body.script === "string" ? body.script.trim() : "";
    const useCustomScript =
      customScript.length > 0 &&
      FORMATS.some((f) => f.id === body.format) &&
      String(body.format) !== "story";
    if (typeof body.script === "string" && body.script.length > 50000)
      return NextResponse.json(
        { error: "Script too long (50,000 char max)" },
        { status: 400 }
      );
    if (typeof body.script === "string" && body.script.trim() && String(body.format) === "story")
      return NextResponse.json(
        { error: "Custom script is only supported on the Classic format. Switch to Story for AI scene-splitting." },
        { status: 400 }
      );
    // Approve-gate: custom script + not approved → 422 with a hint.
    if (useCustomScript && body.approved !== true) {
      return NextResponse.json(
        {
          error:
            "Custom script must be analyzed and approved first. POST /api/videos/analyze-script, then re-submit with `approved: true`.",
          needsApproval: true,
        },
        { status: 422 }
      );
    }

    const niche = String(body.niche ?? "Motivation");
    const tone = String(body.tone ?? "informative");
    const length = String(body.length ?? "medium");
    const voice = String(body.voice ?? "jam");
    if(isLegacyDirectSelection(voice))return NextResponse.json({error:canMutateLegacyLocal(auth.ctx.role)?LOCAL_REPLACEMENT_REFUSAL:"Editor permission required"},{status:canMutateLegacyLocal(auth.ctx.role)?409:403});
    const ttsSpeed = Math.min(Math.max(Number(body.ttsSpeed ?? 1.0), 0.5), 2.0);
    const thumbStyle = String(body.thumbStyle ?? "cinematic");
    const channelId = body.channelId ? String(body.channelId) : null;
    // F-02 (tenant integrity): the channel must belong to the acting
    // organization BEFORE it can be attached to a video — the composite
    // (channelId, organizationId) foreign key enforces this at the database
    // level too, but the scoped lookup gives the caller a clean 400 instead
    // of a raw FK violation (and covers SQLite dev, where db push creates
    // the same constraint).
    if (channelId) {
      const channel = await db.channel.findUnique({ where: { id: channelId } });
      if (!channel)
        return NextResponse.json({ error: "Channel not found" }, { status: 400 });
    }
    const characterId = body.characterId ? String(body.characterId) : null;
    const format = FORMATS.some((f) => f.id === body.format)
      ? String(body.format)
      : "script";
    const renderMode = RENDER_MODES.some((m) => m.id === body.renderMode)
      ? String(body.renderMode)
      : "kenburns";

    // S67 — whiteboard is a story-format mode (the E1 design §2.2 law):
    // creating a classic-script video with it is a contradiction, and a 400
    // here beats a video that can never render.
    // S123 (G1) — the graphics engine lane rides the same law (the engine
    // modes are a set, not a case).
    if ((renderMode === "whiteboard" || renderMode === "graphics") && format !== "story")
      return NextResponse.json(
        { error: "Whiteboard and motion-graphics modes need a scene-based story — create the video with format \"story\"" },
        { status: 400 }
      );

    // ADR 0004 (multi-engine Phase 2) — the canonical engine identity rides
    // creation: the payload MAY carry the picked preset's lane id (the create
    // wizard's pickedType — kept separate from derived format/renderMode
    // precisely because character and story share that pair). Fail-closed
    // cross-validation: unknown lane ids are 400, and a lane that contradicts
    // the derived (format, renderMode) pair is 400 — the identity must agree
    // with the catalogs. Absent/undeterminable lane -> NULL (the ADR's
    // nullable transition state; the resolver then derives or reports the
    // ambiguity VISIBLY, never a silent default). Admission laws below are
    // untouched.
    const laneInput = typeof body.lane === "string" && body.lane.trim() ? body.lane.trim() : null;
    let lane: string | null = null;
    if (laneInput) {
      if (!isVideoType(laneInput))
        return NextResponse.json(
          { error: `Unknown lane "${laneInput}" — valid lanes: story, classic, whiteboard, graphics2d, character, slides` },
          { status: 400 }
        );
      const contract = resolveLane(laneInput);
      if (contract.format !== format || contract.renderMode !== renderMode)
        return NextResponse.json(
          { error: `Lane "${laneInput}" pins format "${contract.format}" + renderMode "${contract.renderMode}", which contradicts the requested format "${format}" + renderMode "${renderMode}"` },
          { status: 400 }
        );
      lane = laneInput;
    }

    // S49 — the content policy (Islamic visual protection). Snapped against
    // the real ids; unknown/absent = null (the "standard" policy — today's
    // behavior). Deliberate human choice, recorded on the row, read by every
    // enforcement layer.
    const contentPolicy =
      String(body.contentPolicy ?? "").trim().toLowerCase() === "islamic-history"
        ? "islamic-history"
        : null;

    // Explicit reviewed Whiteboard create. The signed receipt is the sole
    // narration authority; never let the generic Story AI job rewrite it.
    const reviewed = body.reviewedEvidence === undefined ? null : (() => {
      if (format !== "story" || renderMode !== "whiteboard" || lane !== "whiteboard" || contentPolicy !== null ||
          (body.contentPolicy !== undefined && body.contentPolicy !== "standard") || characterId || customScript)
        throw new TopicEvidenceError("Reviewed claims currently support standard Whiteboard creation only");
      const plan = reviewedWhiteboardPlan(body.reviewedEvidence, topic);
      const unsupported = reviewedWhiteboardVisualReadiness(plan.scenes,plan.review.claims).find(s => !s.treatment);
      if (unsupported) throw new TopicEvidenceError("Claim " + unsupported.index + " is not yet drawable by the native planner. Revise the reviewed claim without changing its meaning, then review it again.", 422);
      return plan;
    })();

    // Stage 5 (module A) — research sources attached at create (the Classic
    // script path from a radar idea). Same validation as the greenlight
    // snapshot: http(s) URLs only, ≤6, field lengths capped.
    const researchSources = Array.isArray(body.researchSources)
      ? JSON.stringify(
          body.researchSources
            .filter(
              (s: { url?: unknown }) =>
                Boolean(s) &&
                typeof s.url === "string" &&
                /^https?:\/\//.test(s.url)
            )
            .slice(0, 6)
            .map((s: { url: string; name?: unknown; host?: unknown }) => ({
              url: s.url.slice(0, 300),
              name: typeof s.name === "string" ? s.name.slice(0, 160) : s.url,
              host: typeof s.host === "string" ? s.host.slice(0, 100) : "",
            }))
        )
      : null;

    // Background-music overrides (null → Settings defaults at render time)
    const musicEnabled =
      typeof body.musicEnabled === "boolean" ? body.musicEnabled : null;
    const musicTrackId = body.musicTrackId ? String(body.musicTrackId) : null;
    if (musicTrackId) {
      const track = await db.musicTrack.findUnique({ where: { id: musicTrackId } });
      if (!track || isOriginalMusicProvider(track.sourceProvider) && !track.isActive)
        return NextResponse.json({ error: "Music track not found or not approved" }, { status: 400 });
    }
    const musicVolume =
      typeof body.musicVolume === "number"
        ? Math.min(Math.max(body.musicVolume, 0), 1)
        : null;
    const musicFadeIn =
      typeof body.musicFadeIn === "number"
        ? Math.min(Math.max(body.musicFadeIn, 0.5), 8)
        : null;
    const musicFadeOut =
      typeof body.musicFadeOut === "number"
        ? Math.min(Math.max(body.musicFadeOut, 0.5), 8)
        : null;
    // Auto-ducking + story-mood overrides (null → Settings defaults)
    const musicDucking =
      typeof body.musicDucking === "boolean" ? body.musicDucking : null;
    const musicDuckingIntensity = isDuckIntensity(body.musicDuckingIntensity)
      ? body.musicDuckingIntensity
      : null;
    const musicMood = isMusicMoodId(body.musicMood) ? body.musicMood : null;

    // Smart Motion (Ken Burns) overrides (null = built-in defaults)
    const MOTION_MODE_IDS = ["smart", "zoom", "pan", "off"];
    const motionMode = MOTION_MODE_IDS.includes(String(body.motionMode))
      ? String(body.motionMode)
      : null;
    const motionIntensity =
      typeof body.motionIntensity === "number"
        ? Math.round(Math.min(Math.max(body.motionIntensity, 0), 30))
        : null;
    const motionCurve = ["smooth", "linear"].includes(String(body.motionCurve))
      ? String(body.motionCurve)
      : null;
    const motionVary = typeof body.motionVary === "boolean" ? body.motionVary : null;

    // Scene transition overrides (null = built-in default: crossfade 0.5s)
    const transitionStyle = TRANSITION_IDS.has(String(body.transitionStyle))
      ? String(body.transitionStyle)
      : null;
    const transitionDuration =
      typeof body.transitionDuration === "number"
        ? sanitizeTransitionDuration(body.transitionDuration)
        : null;

    // Validate the character exists (avoids dangling FK on SQLite)
    const character = characterId
      ? await db.character.findUnique({ where: { id: characterId } })
      : null;
    if (characterId && !character)
      return NextResponse.json({ error: "Character not found" }, { status: 400 });

    // Create the video record first (draft)
    const createVideoRow = (client: Pick<typeof db, "video">) => client.video.create({
      data: {
        organizationId: auth.ctx.organizationId,
        topic,
        niche,
        tone,
        length,
        voice,
        ttsSpeed,
        thumbStyle,
        channelId,
        characterId,
        format,
        renderMode,
        contentPolicy,
        researchSources,
        musicEnabled,
        musicTrackId,
        musicVolume,
        musicFadeIn,
        musicFadeOut,
        musicDucking,
        musicDuckingIntensity,
        musicMood,
        motionMode,
        motionIntensity,
        motionCurve,
        motionVary,
        transitionStyle,
        transitionDuration,
        lane,
        status: "draft",
      },
      include: {
        channel: { select: { name: true } },
        character: { select: { name: true, hasPortrait: true } },
      },
    });

    if (reviewed) {
      // Scene genesis, script and current pre-render reviewed binding land
      // together. If ANY write fails there is no video, job or partial review.
      const saved = await db.$transaction(async tx => {
        const video = await createVideoRow(tx);
        const committed = await commitSceneChanges({
          video, beforeScenes: [], beforeDoc: null, afterScenes: reviewed.scenes, afterDoc: null,
          kind: "epoch", origin: "reviewed-whiteboard-create",
          rowUpdate: { title: topic.slice(0, 80), script: reviewed.review.script, wordCount: reviewed.review.script.split(" ").length, status: "scripted" },
        }, tx);
        const binding = reviewedWhiteboardBinding(reviewed.review, committed.scenes, committed.created);
        let state = initialWorkflowState("automatic");
        const at = new Date().toISOString(), by = auth.ctx.userId;
        const briefJson = JSON.stringify({ subject: topic, audience: niche, tone, format: "Whiteboard" });
        const outcomes: Array<{stage:WbWorkflowStage; artifacts:Record<string,string>}> = [
          {stage:"brief", artifacts:{briefJson,briefHash:computeDependencyFingerprint("brief",{brief:briefJson})}},
          {stage:"script", artifacts:{present:"true",words:String(reviewed.review.script.split(" ").length),paragraphs:"1",...binding}},
          {stage:"storyboard", artifacts:{scenes:String(committed.scenes.length),narrations:String(committed.scenes.length),reviewedBindingHash:binding.reviewedBindingHash}},
        ];
        const log: WbRevisionLogEntry[] = [];
        for (const outcome of outcomes) {
          const next = recordRun(state,outcome.stage,{ok:true,outputArtifacts:outcome.artifacts,providerUsed:null,fallbackUsed:false},at,by);
          state = next.state; log.push(...next.log);
        }
        await tx.whiteboardWorkflow.create({data:{
          organizationId:auth.ctx.organizationId,videoId:video.id,mode:"automatic",schemaVersion:WB_WORKFLOW_SCHEMA_VERSION,revisionLog:log,
          stages:{create:WB_WORKFLOW_STAGES.map(stage=>{const rt=state.stages[stage];return {
            stageId:stage,organizationId:auth.ctx.organizationId,status:rt.status,revision:rt.revision,inputArtifacts:rt.inputArtifacts,
            outputArtifacts:rt.outputArtifacts,providerUsed:rt.providerUsed,fallbackUsed:rt.fallbackUsed,dependencyFingerprint:rt.dependencyFingerprint,
          };})},
        }});
        await tx.activity.create({data:{organizationId:auth.ctx.organizationId,userId:by,videoId:video.id,stage:"create",message:"Created Whiteboard from creator-reviewed claims (not independently fact-verified; pre-render draft)",}});
        return tx.video.findUniqueOrThrow({where:{id:video.id},include:{channel:{select:{name:true}},character:{select:{name:true,hasPortrait:true}}}});
      },{timeout:60_000,maxWait:15_000});
      return NextResponse.json({video:await serializeVideo(saved,saved.channel?.name,{includeScenes:true}), reviewedDraft:true});
    }
    const video = await createVideoRow(db);

    await db.activity.create({
      data: {
        organizationId: auth.ctx.organizationId,
        userId: auth.ctx.userId,
        videoId: video.id,
        stage: "create",
        message: `New video queued: "${topic}" (${niche})${format === "story" ? " · scene-based story" : ""}`,
      },
    });

    // Stage 1 — AI script generation (classic narration OR scene-based story).
    //
    // Stage 1 of the roadmap (task T-1.9): the multi-minute LLM call moved
    // OFF the request path. The route returns 202 with the draft video and
    // the script job runs via startJob + runScriptJob (the same worker the
    // batch route already used) — quota-storm retries included. Clients poll
    // GET /api/videos/[id] (generating.script flag) via pollScript().
    if (useCustomScript) {
      const wordCount = (text: string) =>
        text.split(/\s+/).filter(Boolean).length;
      const title = topic.slice(0, 80);
      const updated = await db.video.update({
        where: { id: video.id },
        data: {
          title,
          script: customScript,
          description: "",
          tags: "",
          wordCount: wordCount(customScript),
          status: "scripted",
          error: null,
        },
        include: {
          channel: { select: { name: true } },
          character: { select: { name: true, hasPortrait: true } },
        },
      });

      await db.activity.create({
        data: {
          organizationId: auth.ctx.organizationId,
          userId: auth.ctx.userId,
          videoId: video.id,
          stage: "script",
          message: `Custom script pasted — "${title}" (${wordCount(customScript)} words, no AI generation)`,
        },
      });

      return NextResponse.json({
        video: (await serializeVideo(updated, updated.channel?.name, {
          includeScenes: true,
        })) as VideoDTO,
      });
    }

    const accepted = await startJob(video.id, "script", () =>
      runScriptJob(video.id)
    );
    if (!accepted) {
      // Practically unreachable for a freshly-created id, but stay honest:
      // surface the dedupe hit instead of silently returning a draft.
      return NextResponse.json(
        { error: "A script job is already running for this video", videoId: video.id },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        video: (await serializeVideo(video, video.channel?.name, {
          includeScenes: true,
        })) as VideoDTO,
        queued: true,
      },
      { status: 202 }
    );
  } catch (err) {
    if(err instanceof TopicEvidenceError)return NextResponse.json({error:err.message},{status:err.status});
    const message = errorText(err, "Invalid request");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
