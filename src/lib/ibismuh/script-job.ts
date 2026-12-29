// Shared AI-script background job with storm-round resilience.
//
// One script job = up to STORM_ROUNDS rounds. Each round runs the full
// generation (which already carries ~16.5 min of 429 backoff inside
// generateScriptPackage / generateSceneScriptPackage); between rounds we
// cool down and then start a FRESH backoff curve — fresh curves re-probe
// the gateway quickly, so short quota windows are caught instead of
// overslept by deep 8.5-minute backoffs.
//
// Cool-downs ESCALATE (3 → 6 → 10 → 15 → 20 min): early rounds catch short
// blips, later rounds settle into a slow heartbeat so a multi-hour quota
// storm gets probed gently instead of hammered (some gateways extend their
// window on every rejected request — hammering self-sustains the block).
//
// Total auto-patience ≈ 6 × 16.5 min backoff + 54 min cool-downs ≈ 2.5 hours
// of riding out sustained quota storms, while the video stays on
// "Writing script…" in the UI (no user action needed).

import { db } from "./tenant-db";
import { writeRenderFailureState } from "./render-failure-state";
import { generateScriptPackage, type ResearchBrief } from "./ai";
import { generateSceneScriptPackage, parseScenes } from "./story";
import { planOpeningStrategy } from "./opening-intelligence";
import { JobCancelledError, cancellableSleep, throwIfCancelled } from "./cancel";
import { errorText } from "@/lib/ibismuh/redact";
import { log } from "./log";
import { ProviderHttpError } from "./providers/http";
import { ScriptResponseError } from "./script-response-safety";
import { commitSceneChanges } from "./scene-revisions";
import { parseTimeline } from "./timeline";

// S57/T-57.2 — the module's logger (the old [script-job] prefix became a binding).
const scriptJobLog = log.child({ mod: "script-job" });

// Stage 2: every db access below flows through the tenant-scoped client —
// the job body inherits the launching request's context (userId/organizationId)
// via AsyncLocalStorage, so the script writes stay inside the owner's org and
// AI calls resolve the owner's provider settings.

const STORM_ROUNDS = 6;
/** Escalating cool-down between storm rounds, in minutes (index = round-1). */
const ROUND_COOLDOWN_MIN = [3, 6, 10, 15, 20];

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
/**
 * Run the AI script stage for a video as a background job body.
 * Handles classic narration AND scene-based story formats, mirrors
 * results into the Video record, and auto-retries across quota storms.
 *
 * opts.brief / opts.extraKeywords — the Topic Radar greenlight path weaves
 * the scan's angle/keywords/why into the prompt and unions the idea's SEO
 * keywords into the final tags. They are captured by the caller's closure
 * (same-process lifetime); after a server restart the job is marked
 * interrupted anyway and a re-kick regenerates without the brief — the same
 * degradation every interrupted stage already has.
 */
export async function runScriptJob(
  videoId: string,
  opts: {
    brief?: ResearchBrief;
    extraKeywords?: string[];
  } = {}
): Promise<void> {
  for (let round = 1; round <= STORM_ROUNDS; round++) {
    // Stop requested while queued/cooling — unwind before touching the DB.
    throwIfCancelled();

    // Fresh state each round — the user may tweak voice/format while waiting.
    const video = await db.video.findUnique({
      where: { id: videoId },
      include: { character: true },
    });

    // Video deleted while the job was queued/running — end quietly.
    if (!video) return;
    if(video.authoredSlideDeckJson!=null)throw new Error("Legacy script generation is unavailable for authored silent decks");

    // Another run already finished the script (e.g. manual re-kick raced us).
    if (video.status === "scripted" && video.script) return;

    try {
      // Phase 2 (master plan after 941a6ee) — the guarded start-marker: the
      // row can vanish between the findUnique above and this write (an E2E
      // teardown or a real deletion). updateMany matches zero rows instead
      // of printing a P2025 — and a zero count bails out BEFORE the
      // expensive provider call: a deleted video never spends tokens.
      const marked = await db.video.updateMany({
        where: { id: videoId },
        data: { status: "scripting", error: null },
      });
      if (!marked.count) {
        log.info(
          "script generation skipped — the video row is already gone (deleted during the run)",
          { mod: "script-job", videoId },
        );
        return;
      }

      // WB-P5 Phase 2 — the deliberate opening plan, built BEFORE the body
      // generation (deterministic, free) and injected into either generator.
      const openingPlan = planOpeningStrategy({
        topic: video.topic,
        format: video.format,
        renderMode: video.renderMode,
        contentPolicy: video.contentPolicy,
        tone: video.tone,
      });

      if (video.format === "story") {
        const pkg = await generateSceneScriptPackage({
          topic: video.topic,
          niche: video.niche,
          tone: video.tone,
          length: video.length,
          brief: opts.brief,
          contentPolicy: video.contentPolicy,
          openingPlan,
          character: video.character
            ? {
                name: video.character.name,
                personality: video.character.personality,
                identityAnchor: video.character.identityAnchor,
              }
            : null,
        });

        // Union the caller's SEO keywords into the tags (research safety net
        // — GLM is asked to weave them in, but never lose radar keywords).
        const modelTags = new Set(pkg.tags.map((t) => t.toLowerCase()));
        for (const k of opts.extraKeywords ?? []) {
          if (modelTags.size >= 12) break;
          modelTags.add(k.toLowerCase());
        }
        const tags = [...modelTags].slice(0, 12);

        // S112 — whole-script regen = EPOCH (fresh ids for all scenes,
        // genesis revisions, retired lines simply stop). The job body runs
        // under the spawning request's tenant ctx, so createdBy resolves.
        // Phase 2 (master plan after 941a6ee) — the row can vanish during
        // the MINUTES-long generation; commitSceneChanges writes the row
        // with a bare update whose P2025 print would fail the integrity
        // contract. Verify existence right before the commit: when the row
        // is gone the generated package is honestly abandoned at info (the
        // spend is already metered; nothing else is owed).
        const stillThere = await db.video.findUnique({
          where: { id: videoId },
          select: { id: true },
        });
        if (!stillThere) {
          log.info(
            "script result write skipped — the video row is already gone (deleted during the run)",
            { mod: "script-job", videoId },
          );
          return;
        }
        await commitSceneChanges({
          video,
          beforeScenes: parseScenes(video.scenes),
          beforeDoc: parseTimeline(video.timeline),
          afterScenes: pkg.scenes,
          afterDoc: parseTimeline(video.timeline),
          kind: "epoch",
          origin: "script-job-regen",
          rowUpdate: {
            title: pkg.title,
            script: pkg.script,
            description: pkg.description,
            tags: tags.join(", "),
            wordCount: wordCount(pkg.script),
            status: "scripted",
            error: null,
          },
        });

        await db.activity.create({
          data: {
            organizationId: video.organizationId,
            videoId,
            stage: "script",
            message: `Scene script written — "${pkg.title}" (${pkg.scenes.length} scenes, ${wordCount(pkg.script)} words)`,
          },
        });
      } else {
        const pkg = await generateScriptPackage({
          topic: video.topic,
          niche: video.niche,
          tone: video.tone,
          length: video.length,
          brief: opts.brief,
          openingPlan,
        });

        // Same keyword union for the classic format (greenlight path).
        const modelTags = new Set(pkg.tags.map((t) => t.toLowerCase()));
        for (const k of opts.extraKeywords ?? []) {
          if (modelTags.size >= 12) break;
          modelTags.add(k.toLowerCase());
        }
        const tags = [...modelTags].slice(0, 12);

        // The completion write is count-gated (Phase 2): a row deleted
        // mid-generation matches zero rows (no P2025 print) and the Activity
        // row — whose FK targets cascade with the video — is skipped with
        // one honest info line.
        const landed = await db.video.updateMany({
          where: { id: videoId },
          data: {
            title: pkg.title,
            script: pkg.script,
            description: pkg.description,
            tags: tags.join(", "),
            wordCount: wordCount(pkg.script),
            status: "scripted",
            error: null,
          },
        });

        if (!landed.count) {
          log.info(
            "script result write skipped — the video row is already gone (deleted during the run)",
            { mod: "script-job", videoId },
          );
          return; // nothing owed — the account is gone, the spend is already metered honestly
        }

        await db.activity.create({
          data: {
            organizationId: video.organizationId,
            videoId,
            stage: "script",
            message: `Script written by GLM — "${pkg.title}" (${wordCount(pkg.script)} words)`,
          },
        });
      }

      return; // landed
    } catch (err) {
      // User pressed Stop — land the video in a clean, re-kickable state and
      // let the cancellation bubble to the registry (row -> "cancelled").
      if (err instanceof JobCancelledError) {
        await db.activity
          .create({
            data: {
              organizationId: video.organizationId,
              videoId,
              stage: "script",
              message: "Script generation stopped by user",
            },
          })
          .catch(() => {});
        // Phase 2 (master plan after 941a6ee) — guarded: a deleted row matches zero rows, no P2025 print.
        await db.video
          .updateMany({ where: { id: videoId }, data: { status: "failed", error: "Cancelled by user" } })
          .catch(() => {});
        throw err;
      }

      const message = err instanceof ProviderHttpError && err.status === 413
        ? "Provider rejected the request as too large (HTTP 413). Review the selected model and account token limits; script was not saved or retried."
        : err instanceof ProviderHttpError && err.status === 403
          ? "Provider refused this request (HTTP 403). Check model access and the selected account/project permissions; script was not saved or retried."
          : errorText(err, "Script generation failed");
      // Provider response bodies can mention other statuses. The typed
      // transport status wins; incomplete script responses are terminal.
      const rateLimited = err instanceof ProviderHttpError
        ? err.status === 429
        : !(err instanceof ScriptResponseError) && /429|too many requests/i.test(message);

      if (rateLimited && round < STORM_ROUNDS) {
        const cooldownMin = ROUND_COOLDOWN_MIN[round - 1] ?? 20;
        scriptJobLog.warn(
          "round exhausted in a quota storm — cooling down, then retrying with a fresh backoff curve",
          { round, rounds: STORM_ROUNDS, cooldownMin }
        );
        // Cancellable — a Stop press lands within 500ms mid-cool-down.
        await cancellableSleep(cooldownMin * 60_000);
        continue;
      }

      // Final round (or a non-rate-limit error) — surface the failure.
      // S135 — ORDER REPAIR: the video row's failure state lands FIRST (it
      // is the money fact — pollScript's honesty gate reads it), and the
      // Activity row is best-effort AFTER it. The old order wrote the
      // activity first and a secondary failure there (a Prisma transaction
      // error under the post-timeout SQLite lock, seen live at the
      // 2026-11-15 dispatch receipts) skipped BOTH writes, leaving a
      // "scripting" row with no error — which the poll then read as
      // success.
      // S69 — the video.error LANE-ATTRIBUTION decision (the S68 close's
      // follow-up question, answered): an ENGINE-lane video's error badge
      // belongs to its render lane. The auto-started story-lane script job
      // is a convenience for whiteboard AND graphics videos (its scenes
      // feed the scaffold); when it fails there, the failure stays in the
      // Activity feed + the row's status (the scaffold's honest "no scenes"
      // gate and the studio's empty state carry the explanation), and
      // video.error is NOT written — the S68 CI race (a script failure
      // poisoning the shared field the engine render's success path clears,
      // timing either way) is gone by construction. S123: the engine lanes
      // are a SET, not a case — graphics joins whiteboard under the same
      // law. Classic videos keep the historical write: for them the script
      // lane IS the money path. renderMode is re-read FRESH — the mode may
      // have switched while this job was retrying.
      const fresh = await db.video.findUnique({
        where: { id: videoId },
        select: { renderMode: true },
      });
      const engineMode = fresh?.renderMode === "whiteboard" || fresh?.renderMode === "graphics";
      // The video row may have been deleted mid-flight — the guarded write
      // (Phase 2, master plan after 941a6ee) tolerates that WITHOUT the
      // P2025/FK print: updateMany matches zero rows instead of throwing,
      // and the Activity row lands only when the update did.
      await writeRenderFailureState({
        videoId,
        organizationId: video.organizationId,
        stage: "script",
        data: engineMode
          ? { status: "failed" }
          : { status: "failed", error: message },
        message: `Script generation failed: ${message}`,
      });
      throw err; // job registry marks the row "failed"
    }
  }
}
