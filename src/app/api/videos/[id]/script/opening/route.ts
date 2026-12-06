// GET/POST /api/videos/[id]/script/opening — WB-P5 Phase 2: the opening
// editor's backend.
//
//   GET (deterministic, free) — the STANDING opening (scene 1's narration
//     for story videos, the first paragraph for classic), the deliberate
//     opening plan (opening-intelligence.ts's strategy pick with its
//     provenance), and the structured editorial review (opening-review.ts:
//     hook score, clichés, title promise, spoken naturalness, duration fit).
//
//   POST action "candidates" — the opening editor's alternatives: one
//     metered LLM round-trip through budget.ts's choke point, every
//     candidate labeled by the strategy it deliberately uses, reviewed by
//     the deterministic checklist, cliché-filtered with the drops counted.
//     Tier-gated on the hook-panel scope (the same capability class: the
//     hook panel generates openers; this generates whole openings — same
//     surface, same per-minute ceiling). DEGRADES HONESTLY: a gateway
//     failure returns 400 with the standing review attached — never
//     invented candidates.
//
// APPLYING a candidate is deliberately NOT this route's job: the client
// writes through the EXISTING battle-tested paths (story: PATCH /scenes
// with index 1 — revision, invalidation and concurrency laws included;
// classic: the script draft's PATCH /api/videos/[id] autosave). One writer
// per field — the opening editor never builds a second commit path.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseScenes } from "@/lib/ibismuh/story";
import { LENGTHS } from "@/lib/ibismuh/types";
import { planOpeningStrategy } from "@/lib/ibismuh/opening-intelligence";
import {
  extractOpening,
  generateOpeningCandidates,
  reviewOpening,
} from "@/lib/ibismuh/opening-review";
import { errorText } from "@/lib/ibismuh/redact";
import { gateTierRequest } from "@/lib/ibismuh/tier-limits";

type Ctx = { params: Promise<{ id: string }> };

/** The duration budget the review's fit check reads — one derivation per
 *  mode, from the length presets the pickers themselves promise. */
function targetWordsFor(video: { format: string; length: string }): number {
  if (video.format === "story")
    return { short: 250, medium: 450, long: 700, sixty: 150 }[video.length] ?? 450;
  return LENGTHS.find((l) => l.id === video.length)?.words ?? 450;
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const standing = extractOpening(video);
  const plan = planOpeningStrategy({
    topic: video.topic,
    format: video.format,
    renderMode: video.renderMode,
    contentPolicy: video.contentPolicy,
    tone: video.tone,
  });
  const review = standing.opening
    ? reviewOpening(standing.opening, {
        title: video.title ?? video.topic,
        targetWords: targetWordsFor(video),
      })
    : null;

  return NextResponse.json({
    opening: standing.opening,
    mode: standing.mode,
    plan: {
      strategy: plan.strategy.id,
      label: plan.strategy.label,
      why: plan.strategy.why,
      blocks: plan.strategy.blocks,
      instructions: plan.strategy.instructions,
      pickedBy: plan.pickedBy,
    },
    review,
    heuristic: true,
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
    candidates?: number;
    strategyOverride?: string;
  };
  if (body.action !== "candidates")
    return NextResponse.json(
      { error: "Pass action:'candidates' (applying a candidate rides the existing PATCH routes)" },
      { status: 400 }
    );

  // The expensive-lane ceiling (tier-limits.ts — its header is the law), on
  // the hook-panel scope: this panel IS the opening-tier of the same
  // capability class (candidate openers → candidate openings).
  const tierGate = await gateTierRequest({
    organizationId: auth.ctx.organizationId,
    userId: auth.ctx.userId,
    scope: "hook-panel",
  });
  if (!tierGate.ok) return NextResponse.json(tierGate.body, { status: tierGate.status });

  const plan = planOpeningStrategy({
    topic: video.topic,
    format: video.format,
    renderMode: video.renderMode,
    contentPolicy: video.contentPolicy,
    tone: video.tone,
    strategyOverride: body.strategyOverride,
  });
  const standing = extractOpening(video);
  const standingReview = standing.opening
    ? reviewOpening(standing.opening, {
        title: video.title ?? video.topic,
        targetWords: targetWordsFor(video),
      })
    : null;

  const scenes = parseScenes(video.scenes);
  const scriptExcerpt = video.script ?? scenes.map((s) => s.narration).join("\n\n");

  try {
    const panel = await generateOpeningCandidates({
      topic: video.topic,
      plan,
      tone: video.tone,
      niche: video.niche,
      title: video.title ?? null,
      targetWords: targetWordsFor(video),
      scriptExcerpt,
      candidates: Number(body.candidates) || 5,
    });
    return NextResponse.json({ ...panel, heuristic: true });
  } catch (err) {
    const message = errorText(err, "The opening candidates panel failed");
    return NextResponse.json(
      {
        error: message,
        // The deterministic half still serves — degraded, honestly labeled.
        degraded: {
          plan: { strategy: plan.strategy.id, label: plan.strategy.label, pickedBy: plan.pickedBy },
          review: standingReview,
          heuristic: true,
        },
      },
      { status: 400 }
    );
  }
}
