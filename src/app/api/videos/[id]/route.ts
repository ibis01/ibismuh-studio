import { isLegacyDirectSelection } from "@/lib/ibismuh/legacy-voice-selection";
import { checkLegacyRowVoice,legacyVoiceStageBusy } from "@/lib/ibismuh/legacy-local-voice";
import { LocalNarrationError } from "@/lib/ibismuh/providers/story-local-tts";
import { deleteAuthoredSlides,AuthoredSlidesError } from "@/lib/ibismuh/authored-slides";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { latestStatsFor } from "@/lib/ibismuh/analytics";
import { jobSnapshot } from "@/lib/ibismuh/jobs";
import { serializeVideo } from "@/lib/ibismuh/serialize";
import {
  RENDER_MODES,
  THUMB_STYLES,
  RENDER_ASPECT_IDS,
  RENDER_FPS,
} from "@/lib/ibismuh/types";
import {
  TRANSITION_IDS,
  TRANSITION_DURATION_MIN,
  TRANSITION_DURATION_MAX,
} from "@/lib/ibismuh/transitions";
import {
  MOTION_MODE_IDS,
  MOTION_CURVE_IDS,
  MOTION_INTENSITY_MIN,
  MOTION_INTENSITY_MAX,
} from "@/lib/ibismuh/motion";
import { isDuckIntensity } from "@/lib/ibismuh/audiomix";
import { isOriginalMusicProvider } from "@/lib/ibismuh/original-music-recipe";
import { isMusicMoodId } from "@/lib/ibismuh/music";
import { CONTENT_POLICY_IDS } from "@/lib/ibismuh/restricted-subjects";
import { sanitizeBrandAccent } from "@/lib/ibismuh/slides-brand";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import {
  resolveRowPlaybook,
  seatableRowLanes,
  type RowSettingsSlice,
} from "@/lib/ibismuh/playbooks/resolver-row";
import {
  COMPOSITOR_PATH_TO_COLUMN,
  SLIDES_PATH_TO_COLUMN,
} from "@/lib/ibismuh/playbooks/adapter-compositor";
import {
  parsePlaybookReceipt,
  serializePlaybookReceipt,
} from "@/lib/ibismuh/playbooks/receipt";
import type { WhiteboardProvenanceMap } from "@/lib/ibismuh/playbooks/provenance";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";
import * as storage from "@/lib/ibismuh/storage";

/** Every artifact keyed off the voice/narration — used when the SCRIPT or
 *  the VOICE/SPEED changes, i.e. when EVERY scene's read is stale. (A
 *  single-scene narration edit invalidates surgically in /scenes.) */
const VOICE_STALE =
  /\/(voiceover\.wav|voice-source\.\w+|final\.mp4|preview\.mp4|subtitles\.srt|short\.mp4|short-thumb\.png|scene-\d{2}\.(wav|mp4))$/;

/** The row-lane column → dotted provenance path map (derived from the
 *  compositor adapter's own maps — no duplicated authority). */
const ROW_COLUMN_PATHS: { path: string; column: string }[] = [
  ...Object.entries(COMPOSITOR_PATH_TO_COLUMN).map(([path, column]) => ({ path, column })),
  ...Object.entries(SLIDES_PATH_TO_COLUMN).map(([path, column]) => ({ path, column })),
];

/** Drop every voice-keyed artifact + reset the stage flags. Returns whether
 *  anything was removed (the client surfaces `invalidated` for a refresh). */
async function invalidateVoiceArtifacts(
  videoId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  let removed = false;
  try {
    const keys = await storage.list(videoId);
    const stale = keys.filter((k) => VOICE_STALE.test(k));
    await Promise.all(stale.map((k) => storage.remove(k).catch(() => {})));
    removed = stale.length > 0;
  } catch {
    /* prefix may not exist yet — non-fatal */
  }
  data.hasVoiceover = false;
  data.audioDuration = null;
  data.voiceSource = "tts";
  data.voiceLabel = null;
  data.hasVideo = false;
  data.hasShort = false;
  data.shortDuration = null;
  data.shortScene = null;
  return removed;
}

// Next.js 16: params is a Promise
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  // tenant-db injects organizationId — a guessed id from ANOTHER tenant
  // resolves to null here, exactly the 404 cross-tenant access must produce.
  const video = await db.video.findUnique({
    where: { id },
    include: {
      channel: { select: { name: true } },
      character: { select: { name: true, hasPortrait: true } },
    },
  });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  return NextResponse.json({
    video: await serializeVideo(video, video.channel?.name, {
      includeScenes: true,
      stats: await latestStatsFor(id),
    }),
    generating: jobSnapshot(id),
  });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  const body = await req.json();

  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const nextVoice=typeof body.voice==="string"?body.voice:video.voice;
  if((isLegacyDirectSelection(nextVoice)||isLegacyDirectSelection(video.voice))&&(body.voice!==undefined||body.ttsSpeed!==undefined||body.renderMode!==undefined||body.characterId!==undefined||body.lane!==undefined)){
    try{
      if(video.authoredSlideDeckJson!=null)throw new LocalNarrationError("Use the authored Slides narrator selection",400);
      if(isLegacyDirectSelection(nextVoice))await checkLegacyRowVoice({...video,voice:nextVoice,ttsSpeed:typeof body.ttsSpeed==="number"?body.ttsSpeed:video.ttsSpeed,
        renderMode:typeof body.renderMode==="string"?body.renderMode:video.renderMode,
        lane:typeof body.lane==="string"?body.lane:video.lane,
        characterId:typeof body.characterId==="string"?body.characterId:video.characterId});
      if(await legacyVoiceStageBusy(id))throw new LocalNarrationError("Wait for the current voiceover or render job",409);
    }catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Local voice unavailable"},{status:e instanceof LocalNarrationError?e.status:400});}
  }
  const data: Record<string, unknown> = {};

  // --- WB-PLAYBOOKS Phase Six: the revision-bound ROW-LANE playbook apply ---
  // The compositor/slides lanes carry no doc envelope — their direction
  // settings are ROW columns — so the apply rides THIS route (the one row
  // write authority). The client NEVER submits patch bytes: it submits the
  // reviewed RESOLUTION REQUEST + the hash it approved, and the server
  // re-resolves against the CURRENT row (the directive's §11 transaction
  // law, identical to the doc lanes'):
  //   1. drift verified — a fresh resolution of the CURRENT row whose hash
  //      differs from the approved one is a 409 (the row changed under the
  //      review; recompute + re-approve).
  //   2. conflicts block — a resolution carrying conflicts is a 422 with
  //      the corrective actions (never a silent partial apply).
  //   3. the patch lands through the EXISTING catalog gates below (the
  //      resolved values are fed through the same validation a manual
  //      pick rides — no gate is bypassed, no second write authority).
  //   4. the receipt (playbook identity + field provenance, appliedAt
  //      stamped at apply time) persists in the SAME write, and the
  //      rendered artifacts die with the direction change (the doc-apply
  //      invalidation law).
  let playbookApplied: string | null = null; // the direction name for the activity row
  // The columns the RESOLUTION itself proposed (its provenance entries are
  // already correct); any OTHER row-lane column that lands in `data` below
  // is an independent authored pick and must update the receipt too.
  const applyProposedColumns = new Set<string>();
  if ((body as Record<string, unknown> | null)?.playbookApply !== undefined) {
    const apply = (body as Record<string, unknown>).playbookApply as Record<string, unknown>;
    const playbookId = apply?.playbookId;
    const playbookVersion = apply?.playbookVersion;
    const applyScope = apply?.applyScope;
    const approvedHash = apply?.resolutionHash;
    if (
      typeof playbookId !== "string" ||
      typeof playbookVersion !== "string" ||
      typeof approvedHash !== "string" ||
      (applyScope !== "unmodified-only" && applyScope !== "all-scenes")
    ) {
      return NextResponse.json(
        {
          error:
            "playbookApply requires playbookId, playbookVersion, applyScope (unmodified-only | all-scenes) and resolutionHash strings",
        },
        { status: 400 }
      );
    }
    const seatable = seatableRowLanes(video.format, video.renderMode);
    if (seatable.length === 0) {
      return NextResponse.json(
        {
          error:
            "This lane resolves its direction through its own doc path (whiteboard → PUT /whiteboard with playbookApply, graphics → PUT /graphics with playbookApply)",
        },
        { status: 400 }
      );
    }
    const claimedLane = typeof apply.lane === "string" ? apply.lane : seatable[0];
    if (!seatable.includes(claimedLane)) {
      return NextResponse.json(
        {
          error: `Lane "${claimedLane}" is not seatable by this video (${video.format} + ${video.renderMode}) — seatable lanes: ${seatable.join(", ")}`,
        },
        { status: 400 }
      );
    }
    const overrides =
      apply.overrides !== undefined &&
      typeof apply.overrides === "object" &&
      apply.overrides !== null
        ? (apply.overrides as PlaybookOverrides)
        : undefined;
    const row: RowSettingsSlice = {
      motionMode: video.motionMode,
      motionIntensity: video.motionIntensity,
      motionCurve: video.motionCurve,
      motionVary: video.motionVary,
      transitionStyle: video.transitionStyle,
      transitionDuration: video.transitionDuration,
      musicMood: video.musicMood,
      musicDucking: video.musicDucking,
      musicDuckingIntensity: video.musicDuckingIntensity,
      ...(claimedLane === "slides" ? { brandAccent: video.brandAccent } : {}),
    };
    const receipt = parsePlaybookReceipt(video.playbookReceipt);

    // The apply transaction re-resolves (same computation as review).
    const resolution = resolveRowPlaybook({
      row,
      playbookId,
      playbookVersion,
      lane: claimedLane,
      applyScope: applyScope as PlaybookApplyScope,
      ...(overrides ? { overrides } : {}),
      ...(receipt?.provenance ? { provenance: receipt.provenance } : {}),
    });
    if (!resolution.ok) {
      return NextResponse.json(
        {
          error: `The playbook apply could not complete — ${resolution.message ?? resolution.code}`,
          resolution,
        },
        { status: 422 }
      );
    }
    if ((resolution.conflicts ?? []).length > 0) {
      return NextResponse.json(
        {
          error: "The resolution carries unresolved conflicts — resolve them and approve again.",
          resolution,
        },
        { status: 422 }
      );
    }
    // THE HASH LAW: the approved resolution IS the applied one.
    if (resolution.resolutionHash !== approvedHash) {
      return NextResponse.json(
        {
          error:
            "This video changed under you — the approved resolution hash no longer matches a fresh resolution of the current row. The playbook review must be recomputed.",
          fresh: { resolutionHash: resolution.resolutionHash },
        },
        { status: 409 }
      );
    }
    // The receipt (appliedAt stamped NOW — the resolution stays pure).
    const meta = resolution.meta
      ? {
          ...resolution.meta,
          playbook: resolution.meta.playbook
            ? { ...resolution.meta.playbook, appliedAt: new Date().toISOString() }
            : undefined,
        }
      : undefined;
    if (meta) {
      data.playbookReceipt = serializePlaybookReceipt(meta);
    }
    // The resolved values flow through the EXISTING catalog gates below —
    // the apply never bypasses a gate, it only computes honest values.
    for (const [column, value] of Object.entries(resolution.proposed ?? {})) {
      (body as Record<string, unknown>)[column] = value;
      applyProposedColumns.add(column);
    }
    playbookApplied = resolution.playbook?.name ?? playbookId;
  }

  if (typeof body.title === "string") data.title = body.title.slice(0, 120);
  if (typeof body.script === "string") {
    const newScript = body.script;
    const oldScript = video.script ?? "";
    const newWordCount = newScript.split(/\s+/).filter(Boolean).length;
    data.script = newScript;
    data.wordCount = newWordCount;

    // When the script meaningfully changes, downstream artifacts built from
    // the old text no longer match. Drop the voiceover (and any rendered
    // MP4/short that contained it) so the UI re-offers those stages. The
    // thumbnail stays — it depends on the topic, not the script.
    //
    // `body.preserveArtifacts` opt-out: when the user explicitly says they're
    // only fixing typos and want to keep everything, we skip invalidation.
    const preserveArtifacts = body.preserveArtifacts === true;
    const changedEnough =
      Math.abs(newWordCount - (video.wordCount ?? 0)) > 5 ||
      newScript.trim() !== oldScript.trim();

    if (changedEnough && !preserveArtifacts && oldScript.trim()) {
      // Stage 4a (T-4.0): storage-backed invalidation. The old raw-fs pass
      // both bypassed the s3 driver AND matched stale pre-T-3.7 file names
      // (render.mp4, scene-N-clip.*) — under local it silently missed
      // final/preview/scene-NN clips, under s3 it removed nothing at all.
      // Artifacts keyed off the OLD narration die; scene art PNGs, stock
      // clips and thumbnails stay (they depend on visuals, not narration).
      await invalidateVoiceArtifacts(id, data);
    }
  }
  if (typeof body.description === "string")
    data.description = body.description.slice(0, 5000);
  if (typeof body.tags === "string") data.tags = body.tags.slice(0, 500);
  if (typeof body.voice === "string") data.voice = body.voice;
  if (typeof body.ttsSpeed === "number")
    data.ttsSpeed = Math.min(Math.max(body.ttsSpeed, 0.5), 2.0);

  // A voice or speed change makes EVERY scene's read stale — and the
  // voiceover stage now KEEPS existing per-scene WAVs (resume semantics in
  // story.ts), so they must be dropped here or the next voiceover job would
  // silently keep the old voice for every scene it skips.
  const voiceChanged =
    (typeof body.voice === "string" && body.voice !== video.voice) ||
    (typeof body.ttsSpeed === "number" &&
      Math.min(Math.max(body.ttsSpeed, 0.5), 2.0) !== video.ttsSpeed);
  if (voiceChanged && (video.hasVoiceover || isLegacyDirectSelection(video.voice)||isLegacyDirectSelection(nextVoice))) {
    await invalidateVoiceArtifacts(id, data);
  }
  if (typeof body.channelId === "string" || body.channelId === null) {
    if (body.channelId) {
      // F-02 (tenant integrity): same-organization channel lookup — the
      // composite DB foreign key backstops this at the storage layer.
      const channel = await db.channel.findUnique({
        where: { id: String(body.channelId) },
      });
      if (!channel)
        return NextResponse.json({ error: "Channel not found" }, { status: 400 });
    }
    data.channelId = body.channelId;
  }
  if (typeof body.characterId === "string" || body.characterId === null) {
    if (body.characterId) {
      const character = await db.character.findUnique({
        where: { id: String(body.characterId) },
      });
      if (!character)
        return NextResponse.json({ error: "Character not found" }, { status: 400 });
    }
    data.characterId = body.characterId;
  }
  // S67 — whiteboard is a story-format mode (the E1 design §2.2 law:
  // narration comes from scenes). Switching a classic-script video over
  // returns 409 with the convert-first hint — the existing convert job
  // turns script → story, after which the mode switch succeeds.
  if (RENDER_MODES.some((m) => m.id === body.renderMode)) {
    if (body.renderMode === "whiteboard" && video.format !== "story") {
      return NextResponse.json(
        { error: "Whiteboard needs a scene-based story — convert the script first (the Convert button on the Script tab), then switch the mode" },
        { status: 409 }
      );
    }
    data.renderMode = String(body.renderMode);
  }

  // S12 — the cover's STYLE (the subject's sibling axis: S9 picked WHICH
  // moment the cover depicts, this picks WHAT the art looks like). The
  // style feeds the thumbnail job's art direction AND leads the A/B
  // variants set at GENERATION time, so a flip invalidates nothing — the
  // standing cover stays until the studio's Regenerate arm repaints it.
  // Catalog-gated like every pick: a hostile or foreign id dies here with
  // a readable 400, never reaching the row.
  if (typeof body.thumbStyle === "string") {
    const style = body.thumbStyle.trim();
    if (!THUMB_STYLES.some((t) => t.id === style)) {
      return NextResponse.json(
        { error: `Unknown thumbnail style "${style.slice(0, 40)}" — pick one from the style catalog` },
        { status: 400 }
      );
    }
    data.thumbStyle = style;
  }

  // Background-music overrides (null = follow Settings defaults)
  if (typeof body.musicEnabled === "boolean" || body.musicEnabled === null)
    data.musicEnabled = body.musicEnabled;
  if (typeof body.musicTrackId === "string" || body.musicTrackId === null) {
    if (body.musicTrackId) {
      const track = await db.musicTrack.findUnique({
        where: { id: String(body.musicTrackId) },
      });
      if (!track || isOriginalMusicProvider(track.sourceProvider) && !track.isActive)
        return NextResponse.json({ error: "Music track not found or not approved" }, { status: 400 });
    }
    data.musicTrackId = body.musicTrackId;
  }
  if (typeof body.musicVolume === "number")
    data.musicVolume = Math.min(Math.max(body.musicVolume, 0), 1);
  if (typeof body.musicFadeIn === "number")
    data.musicFadeIn = Math.min(Math.max(body.musicFadeIn, 0.5), 8);
  if (typeof body.musicFadeOut === "number")
    data.musicFadeOut = Math.min(Math.max(body.musicFadeOut, 0.5), 8);
  // Auto-ducking + story-mood overrides (null = follow Settings defaults)
  if (typeof body.musicDucking === "boolean" || body.musicDucking === null)
    data.musicDucking = body.musicDucking;
  if (isDuckIntensity(body.musicDuckingIntensity) || body.musicDuckingIntensity === null)
    data.musicDuckingIntensity = body.musicDuckingIntensity;
  if (isMusicMoodId(body.musicMood) || body.musicMood === null)
    data.musicMood = body.musicMood;

  // Smart Motion (Ken Burns) + scene-transition overrides — S15, the
  // motion's gate (the S12/S13/S14 catalog-gate law): a PRESENT but
  // illegal value dies with a readable 400 before any write — foreign
  // mode/curve/style ids, non-integer or off-window intensities, blend
  // lengths outside the 0.2..1.5s window, type confusion, injection
  // shapes — instead of the old silent drop/clamp (a hostile PATCH must
  // not look like it worked). null clears to the built-in default
  // (smart / 12% / smooth / varied motion; crossfade 0.5s — hard cuts
  // for a slides row with no pick); an absent key stays untouched. The
  // membership lists are the SHARED catalogs (motion.ts, transitions.ts)
  // the studio pickers and the render resolvers read, so the gate and
  // the dropdowns can never disagree.
  if (body.motionMode !== undefined) {
    if (body.motionMode === null) {
      data.motionMode = null;
    } else if (
      typeof body.motionMode === "string" &&
      MOTION_MODE_IDS.includes(body.motionMode)
    ) {
      data.motionMode = body.motionMode;
    } else {
      return NextResponse.json(
        {
          error: `Invalid motionMode — pick one of ${MOTION_MODE_IDS.join(
            ", "
          )}, or null for the smart default`,
        },
        { status: 400 }
      );
    }
  }
  if (body.motionIntensity !== undefined) {
    if (body.motionIntensity === null) {
      data.motionIntensity = null;
    } else if (
      typeof body.motionIntensity === "number" &&
      Number.isInteger(body.motionIntensity) &&
      body.motionIntensity >= MOTION_INTENSITY_MIN &&
      body.motionIntensity <= MOTION_INTENSITY_MAX
    ) {
      data.motionIntensity = body.motionIntensity;
    } else {
      return NextResponse.json(
        {
          error: `Invalid motionIntensity — an integer ${MOTION_INTENSITY_MIN}..${MOTION_INTENSITY_MAX} (% zoom amplitude), or null for the 12 default`,
        },
        { status: 400 }
      );
    }
  }
  if (body.motionCurve !== undefined) {
    if (body.motionCurve === null) {
      data.motionCurve = null;
    } else if (
      typeof body.motionCurve === "string" &&
      MOTION_CURVE_IDS.includes(body.motionCurve)
    ) {
      data.motionCurve = body.motionCurve;
    } else {
      return NextResponse.json(
        {
          error: `Invalid motionCurve — pick one of ${MOTION_CURVE_IDS.join(
            ", "
          )}, or null for the smooth default`,
        },
        { status: 400 }
      );
    }
  }
  if (body.motionVary !== undefined) {
    if (body.motionVary === null) {
      data.motionVary = null;
    } else if (typeof body.motionVary === "boolean") {
      data.motionVary = body.motionVary;
    } else {
      return NextResponse.json(
        {
          error:
            "Invalid motionVary — true varies the move between scenes, false repeats one move, null returns to the default (varied)",
        },
        { status: 400 }
      );
    }
  }
  if (body.transitionStyle !== undefined) {
    if (body.transitionStyle === null) {
      data.transitionStyle = null;
    } else if (
      typeof body.transitionStyle === "string" &&
      TRANSITION_IDS.has(body.transitionStyle)
    ) {
      data.transitionStyle = body.transitionStyle;
    } else {
      return NextResponse.json(
        {
          error: `Unknown transitionStyle "${String(body.transitionStyle).slice(
            0,
            40
          )}" — pick one from the transition catalog, or null for the format default`,
        },
        { status: 400 }
      );
    }
  }
  if (body.transitionDuration !== undefined) {
    if (body.transitionDuration === null) {
      data.transitionDuration = null;
    } else if (
      typeof body.transitionDuration === "number" &&
      Number.isFinite(body.transitionDuration) &&
      body.transitionDuration >= TRANSITION_DURATION_MIN &&
      body.transitionDuration <= TRANSITION_DURATION_MAX
    ) {
      data.transitionDuration = body.transitionDuration;
    } else {
      return NextResponse.json(
        {
          error: `Invalid transitionDuration — a blend length between ${TRANSITION_DURATION_MIN}s and ${TRANSITION_DURATION_MAX}s, or null for the 0.5s default`,
        },
        { status: 400 }
      );
    }
  }

  // WB-PLAYBOOKS Phase Six — the brandAccent gate (the S12/S13/S14
  // catalog-gate law, applied to the slides brand-kit column): the
  // slides lane's ONE-accent knob. A PRESENT but illegal value dies with
  // a readable 400 before any write — the sanitizeBrandAccent law
  // (slides-brand.ts) is the same one the brand route enforces, so the
  // gate and the playbook adapter can never disagree. null clears to the
  // built-in per-slide catalog accents; an absent key stays untouched.
  if (body.brandAccent !== undefined) {
    if (body.brandAccent === null) {
      data.brandAccent = null;
    } else {
      const hex = sanitizeBrandAccent(body.brandAccent);
      if (!hex) {
        return NextResponse.json(
          { error: "Invalid brandAccent — a #rrggbb (or #rgb) hex color, or null for the built-in accent catalog" },
          { status: 400 }
        );
      }
      data.brandAccent = hex;
    }
  }

  // Stage 6 render defaults — per-project aspect ratio, frame rate, caption
  // burn-in (T-6.7/T-6.8). These ride alongside the existing overrides; the
  // render job reads them from the video row when no per-render override
  // is supplied in the POST /render body. null = "16:9" / 30 fps / sidecar SRT.
  //
  // S13 — the frame's gate (the S12 catalog-gate law): a PRESENT but
  // illegal value dies with a readable 400 before any write — junk
  // strings, off-catalog numbers, type confusion — instead of the old
  // silent drop (a hostile PATCH must not look like it worked). null
  // clears to the default; an absent key stays untouched. The membership
  // lists are the SHARED catalog (types.ts) the studio picker shows, so
  // the gate and the dropdown can never disagree. Slides rows keep the
  // permissive write (the export presets PATCH blindly; the render job
  // forces 9:16 there — the row value is inert, the studio's picker is
  // what stays honest by locking vertical for slides).
  if (body.aspectRatio !== undefined) {
    if (body.aspectRatio === null) {
      data.aspectRatio = null;
    } else if (
      typeof body.aspectRatio === "string" &&
      (RENDER_ASPECT_IDS as readonly string[]).includes(body.aspectRatio)
    ) {
      data.aspectRatio = body.aspectRatio;
    } else {
      return NextResponse.json(
        {
          error: `Invalid aspectRatio — pick one of ${RENDER_ASPECT_IDS.join(
            ", "
          )}, or null for the 16:9 default`,
        },
        { status: 400 }
      );
    }
  }
  if (body.frameRate !== undefined) {
    if (body.frameRate === null) {
      data.frameRate = null;
    } else if (
      typeof body.frameRate === "number" &&
      Number.isInteger(body.frameRate) &&
      (RENDER_FPS as readonly number[]).includes(body.frameRate)
    ) {
      data.frameRate = body.frameRate;
    } else {
      return NextResponse.json(
        {
          error: `Invalid frameRate — pick one of ${RENDER_FPS.join(
            ", "
          )}, or null for the 30 fps default`,
        },
        { status: 400 }
      );
    }
  }
  // S14 — the delivery's gate (the S12/S13 catalog-gate law): a PRESENT but
  // non-boolean burnCaptions dies with a readable 400 before any write —
  // numbers, strings, type confusion. null clears to the default (burned
  // for video modes, off for slides); an absent key stays untouched. The
  // row's pick is what a bare render honors (the render route resolves
  // body > row > format default through the shared S14 chain).
  if (body.burnCaptions !== undefined) {
    if (body.burnCaptions === null) {
      data.burnCaptions = null;
    } else if (typeof body.burnCaptions === "boolean") {
      data.burnCaptions = body.burnCaptions;
    } else {
      return NextResponse.json(
        {
          error:
            "Invalid burnCaptions — true burns captions into the frame, false ships a sidecar SRT, null returns to the default",
        },
        { status: 400 }
      );
    }
  }

  // S52 — the content policy's PATCH gate (the S12/S13/S14 catalog-gate
  // law, applied to the S49 column): a PRESENT but illegal value dies with
  // a readable 400 before any write — foreign ids, type confusion — never
  // the silent snap the CREATE route uses (create snaps because the value
  // rides a brand-new row; PATCH must be honest about a hostile write).
  // `null` clears to the standard policy; an absent key stays untouched.
  // The flip is a DELIBERATE human choice: activity-logged either way, and
  // it NEVER derives from the production profile at runtime — the column
  // is the one truth every enforcement layer reads (docs/design §3.2).
  // Consequences stay visible: artifacts built under the OLD policy are
  // not silently wiped — the QC restricted-visual gate re-verifies on the
  // next render, and the human re-runs the stages that must re-comply.
  let policyFlip: "on" | "off" | null = null;
  if (body.contentPolicy !== undefined) {
    const next = body.contentPolicy;
    if (
      next === null ||
      (typeof next === "string" &&
        (CONTENT_POLICY_IDS as readonly string[]).includes(next))
    ) {
      // The column's value domain is null | "islamic-history" (the S49
      // create snap) — a friendly "standard" normalizes to null rather
      // than introducing a third stored shape.
      const nextVal =
        next === null || next === "standard" ? null : "islamic-history";
      if (nextVal !== (video.contentPolicy ?? null)) {
        data.contentPolicy = nextVal;
        policyFlip = nextVal === "islamic-history" ? "on" : "off";
      }
    } else {
      return NextResponse.json(
        {
          error: `Invalid contentPolicy — pick one of ${CONTENT_POLICY_IDS.join(
            ", "
          )}, or null for the standard policy`,
        },
        { status: 400 }
      );
    }
  }

  // Status transitions (mark ready / retry). "published" is deliberately NOT
  // client-writable (S17): the ship machine lives in /publish + the upload
  // job — the route flips "publishing" on acceptance, the job flips
  // "published" / "publish-failed" on the real outcome. The old client write
  // was a fossil: it PATCHed the string and logged a "Published to YouTube
  // queue" activity while nothing queued, nothing uploaded.
  if (typeof body.status === "string") {
    const allowed = ["draft", "scripted", "voiced", "ready", "failed"];
    if (!allowed.includes(body.status))
      return NextResponse.json(
        {
          error:
            body.status === "published"
              ? "Publishing is not a status write — use the publish flow (POST /api/videos/[id]/publish)"
              : "Invalid status",
        },
        { status: 400 }
      );
    data.status = body.status;

    if (body.status === "ready") {
      await db.activity.create({
        data: {
          organizationId: auth.ctx.organizationId,
          userId: auth.ctx.userId,
          videoId: id,
          stage: "ready",
          message: `Package complete — "${video.title ?? video.topic}" is ready to upload`,
        },
      });
    }
  }

  // S52 — the flip goes on the record BEFORE the write lands (the activity
  // row is what makes "deliberate human choice" auditable later).
  if (policyFlip) {
    await db.activity.create({
      data: {
        organizationId: auth.ctx.organizationId,
        userId: auth.ctx.userId,
        videoId: id,
        stage: "script",
        level: "warn",
        message:
          policyFlip === "on"
            ? "Content policy set to islamic-history — restricted-subject protection now applies to every generation layer (script, director, image prompts, edits) and the QC visual gate holds export until verified."
            : "Content policy cleared to standard — restricted-subject protection is OFF. Existing artifacts are not wiped; re-render and re-verify anything that must comply.",
      },
    });
  }

  // WB-PLAYBOOKS Phase Six — the receipt's provenance stays HONEST about
  // every write: any row-lane column that landed in `data` OUTSIDE the
  // resolution's own proposal (a hand pick through the studio pickers, a
  // null clear, an explicit pick alongside an apply) is an AUTHORED write
  // and rewrites that path's origin — a later resolution then PRESERVES
  // the pick instead of silently restyling it (the §5.2 ownership law).
  // The apply's own columns are skipped (the resolution already stamped
  // their origins — playbook_default for defaults, authored for overrides).
  if (ROW_COLUMN_PATHS.some((c) => c.column in data)) {
    const baseMeta =
      (typeof data.playbookReceipt === "string" ? parsePlaybookReceipt(data.playbookReceipt) : null) ??
      parsePlaybookReceipt(video.playbookReceipt) ?? { provenance: {} };
    const provenance: WhiteboardProvenanceMap = { ...(baseMeta.provenance ?? {}) };
    for (const { column, path } of ROW_COLUMN_PATHS) {
      if (column in data && !applyProposedColumns.has(column)) {
        provenance[path] = "authored";
      }
    }
    data.playbookReceipt = serializePlaybookReceipt({
      ...(baseMeta.playbook ? { playbook: baseMeta.playbook } : {}),
      provenance,
    });
  }

  const updated = await db.video.update({
    where: { id },
    data,
    include: {
      channel: { select: { name: true } },
      character: { select: { name: true, hasPortrait: true } },
    },
  });

  // WB-PLAYBOOKS Phase Six — the apply's invalidation + activity law (the
  // doc-apply behavior, mirrored): a direction change re-dresses the
  // RENDER (camera, transitions, music, accent) — the standing final and
  // the previews die with it, exactly the way a whiteboard doc save does,
  // and the activity row records the direction that was applied.
  if (playbookApplied) {
    await invalidateRenderedArtifacts(id).catch(() => {});
    await db.activity.create({
      data: {
        organizationId: auth.ctx.organizationId,
        userId: auth.ctx.userId,
        videoId: id,
        stage: "script",
        message: `Production direction applied — "${playbookApplied}" (the row's motion/transition/music settings were restyled; rendered artifacts invalidated — re-render to see the direction)`,
      },
    });
  }

  return NextResponse.json({
    video: await serializeVideo(updated, updated.channel?.name, { includeScenes: true }),
    ...(playbookApplied ? { playbookApplied } : {}),
  });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const { id } = await ctx.params;
  // Scoped lookup FIRST — the uploads/<id>/ tree is only touched after the
  // row is proven to belong to the caller's organization (no path-traversal
  // style cross-tenant deletes).
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });

  if(video.authoredSlideDeckJson!=null){
    try{await deleteAuthoredSlides(video);}
    catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Could not delete authored deck"},{status:e instanceof AuthoredSlidesError?e.status:500});}
  }else await db.video.delete({ where: { id } });

  // Stage 1 (task T-1.13, audit defect D-05): the DB row cascade no longer
  // orphans the media tree. Stage 4a (T-4.0): the wipe goes through the
  // storage driver — removePrefix works under local AND s3, and decrements
  // the org quota (the old raw-fs rmSync was a silent no-op under s3).
  try {
    await storage.removePrefix(id);
  } catch {
    // best-effort — a stuck object must not fail the delete; a periodic
    // orphan sweep can clean strays later.
  }

  return NextResponse.json({ success: true });
}
