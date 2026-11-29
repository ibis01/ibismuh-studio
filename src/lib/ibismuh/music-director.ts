// Music Director V2 — the recommendation + approval engine.
//
// THE PRODUCT LAW (V2 §pipeline + V2.1 §free-first + §29):
//   recommend → preview → EXPLICIT approval → rights verification →
//   controlled acquisition. Every step is receipted; nothing is silent.
//   The Director NEVER writes a render-side pick by itself — only an
//   approved recommendation applies (pins the approved track onto the
//   video row), and the approval re-verifies the rights record AT APPROVAL
//   TIME (a record that degraded between recommendation and approval
//   refuses with the reason, never applies).
//
// FREE-FIRST RANKING (V2.1): the pool is the recommendable set only (the
// rights law's gate); ranking is SUITABILITY FIRST — license tier and cost
// are tie-breakers inside a bounded bonus (≤ 0.06), so a substantially
// better-suitable track can never be outranked by a merely cheaper one.
// Tier order: org library (B) → platform originals (A) → verified free (C)
// → commercial (D). Free paths cost $0; commercial D is blocked until a
// platform agreement exists (nothing to bill today — recorded as such).

import { db } from "./tenant-db";
import { currentCtx } from "./tenant";
import { log } from "./log";
import type { MusicTrack } from "@prisma/client";
import {
  isCommercialEligible,
  isRecommendable,
  rightsBadge,
  sanitizeLicenseCategory,
  type LicenseCategory,
} from "./music-rights";
import { moodTags } from "./music";

const directorLog = log.child({ mod: "music-director" });

import fs from "fs";
import path from "path";
import { UPLOAD_ROOT } from "./storage";

// ---------- ranking (pure, unit-pinned) ----------

/** The candidate snapshot the UI + the persisted record both read. */
export interface DirectorCandidate {
  trackId: string;
  name: string;
  moodTags: string[];
  durationSec: number;
  category: LicenseCategory;
  score: number; // suitability 0..1 (mood match, loop fit, length headroom)
  tierBonus: number; // the bounded license-tier tie-break (≤ TIER_BONUS_CAP)
  rankKey: number; // score + tierBonus — the sort key
  reasons: string[];
  commercialEligible: boolean;
  badge: ReturnType<typeof rightsBadge>;
  costMicros: number; // free categories are $0; D costs only with an agreement
}

/** The bounded tie-break — a tier bonus must never jump a substantially
 *  better-suitable track (the V2.1 law verbatim). */
export const TIER_BONUS_CAP = 0.06;

export const TIER_ORDER: Record<LicenseCategory, number> = {
  org_owned_verified: 4,
  platform_owned: 3,
  verified_free_license: 2,
  platform_licensed_commercial: 1,
  unverified: 0,
};

const TIER_LABELS: Record<LicenseCategory, string> = {
  org_owned_verified: "org library",
  platform_owned: "Ibismuh original",
  verified_free_license: "verified free license",
  platform_licensed_commercial: "licensed commercial",
  unverified: "unverified",
};

export function tierBonusFor(category: LicenseCategory): number {
  if (category === "unverified") return 0;
  // 4 tiers spread inside the cap; D gets none (it must EARN its slot).
  return (TIER_ORDER[category] / 4) * TIER_BONUS_CAP;
}

/**
 * Suitability — the mood-tag match dominates (the Director's whole point is
 * "the right kind of music for this video"), loop-fit and length headroom
 * break ties inside the same mood class. 0..1.
 */
export function suitabilityScore(
  track: { moods: string; durationSec: number },
  ctx: { moodTags: string[]; audioDurationSec: number | null }
): { score: number; matches: number; loopFree: boolean } {
  const trackTags = track.moods.toLowerCase().split(",").map((m) => m.trim()).filter(Boolean);
  const wanted = ctx.moodTags.map((m) => m.toLowerCase());
  const matches = trackTags.filter((t) => wanted.includes(t)).length;
  const matchPart = wanted.length > 0 ? Math.min(matches / Math.max(wanted.length, 1), 1) : 0;
  const need = ctx.audioDurationSec ?? 0;
  const loopFree = need > 0 ? track.durationSec >= need : track.durationSec >= 60;
  const loopPart = loopFree ? 0.15 : 0;
  const lengthPart = need > 0 ? Math.min(track.durationSec / Math.max(need, 1), 1) * 0.1 : 0.05;
  return {
    score: Math.min(matchPart * 0.75 + loopPart + lengthPart, 1),
    matches,
    loopFree,
  };
}

/**
 * The ranked candidate list — the ONE ranking law every surface reads.
 * Unverified rows are pre-filtered (the pool is recommendable only);
 * monetized intent ALSO drops rows that fail commercial eligibility.
 * `extraMoodTags` — raw library-tag sets from callers whose mood context is
 * not a preset id (the Topic Radar's per-topic fallback maps niche → tags);
 * used only when `moodId` is absent.
 */
export function rankCandidates(
  tracks: MusicTrack[],
  ctx: {
    moodId: string | null;
    niche: string | null;
    audioDurationSec: number | null;
    monetized: boolean;
    extraMoodTags?: string[];
  }
): DirectorCandidate[] {
  const wantedTags = ctx.moodId
    ? moodTags(ctx.moodId)
    : (ctx.extraMoodTags ?? []);
  const pool = tracks.filter((t) => {
    if (!t.isActive) return false;
    if (!isRecommendable(t)) return false;
    if (ctx.monetized && !isCommercialEligible(t)) return false;
    return true;
  });
  const candidates = pool.map((t) => {
    const category = sanitizeLicenseCategory(t.licenseCategory);
    const { score, matches, loopFree } = suitabilityScore(t, {
      moodTags: wantedTags,
      audioDurationSec: ctx.audioDurationSec,
    });
    const tierBonus = tierBonusFor(category);
    const reasons: string[] = [];
    if (matches > 0) reasons.push(`${matches} mood-tag match${matches === 1 ? "" : "es"} (${wantedTags.filter((w) => t.moods.toLowerCase().includes(w)).join(", ")})`);
    else reasons.push("no mood-tag match — ranked on fit alone");
    if (loopFree && (ctx.audioDurationSec ?? 0) > 0) reasons.push("loop-free fit for the program length");
    reasons.push(`${TIER_LABELS[category]} tier`);
    if (t.isOriginal) reasons.push("platform-owned synthesis — zero third-party risk");
    const commercialEligible = isCommercialEligible(t);
    return {
      trackId: t.id,
      name: t.name,
      moodTags: t.moods.split(",").map((m) => m.trim()).filter(Boolean),
      durationSec: t.durationSec,
      category,
      score: Math.round(score * 1000) / 1000,
      tierBonus,
      rankKey: Math.round((score + tierBonus) * 1000) / 1000,
      reasons,
      commercialEligible,
      badge: rightsBadge(t),
      costMicros: category === "platform_licensed_commercial" ? -1 : 0, // -1 = priced by agreement; free paths $0
    } satisfies DirectorCandidate;
  });
  return candidates.sort((a, b) => b.rankKey - a.rankKey || a.name.localeCompare(b.name));
}

// ---------- the service ----------

export interface DirectorDecisionContext {
  videoId: string;
  moodId: string | null;
  niche: string | null;
  audioDurationSec: number | null;
  monetized: boolean;
}

/** Recommend for one video: rank the pool, persist the record, return the
 *  ranked snapshot. A recommendation has ZERO render-side effect — it is
 *  a proposal with evidence attached. */
export async function recommendForVideo(ctx: DirectorDecisionContext) {
  const actor = currentCtx();
  if (!actor) throw new Error("Recommending requires a signed-in user");
  const tracks = await db.musicTrack.findMany();
  const candidates = rankCandidates(tracks, ctx);
  const top = candidates[0] ?? null;
  const record = await db.musicDirectorPick.create({
    data: {
      organizationId: actor.organizationId,
      videoId: ctx.videoId,
      status: "recommended",
      mood: ctx.moodId,
      niche: ctx.niche,
      monetized: ctx.monetized,
      durationSec: ctx.audioDurationSec,
      recommendedTrackId: top?.trackId ?? null,
      candidatesJson: JSON.stringify(candidates.slice(0, 12)),
    },
  });
  directorLog.info("music director recommendation recorded", {
    videoId: ctx.videoId,
    picks: candidates.length,
    top: top?.name ?? "none",
  });
  return { record, candidates: candidates.slice(0, 12) };
}

/**
 * APPROVAL-TIME RIGHTS VERIFICATION — the gate the approval button runs.
 * Re-reads the track NOW (the record may have degraded since the
 * recommendation), re-checks recommendability + (monetized ? commercial
 * eligibility) + that the FILE is actually present, and returns the
 * evidence receipt. Throws with the honest reason on any refusal.
 */
export async function verifyForApproval(trackId: string, monetized: boolean) {
  const track = await db.musicTrack.findUnique({ where: { id: trackId } });
  if (!track) throw new Error("The approved track no longer exists in the library");
  if (!track.isActive) throw new Error(`"${track.name}" is inactive in the library — re-activate it before approving`);
  if (!isRecommendable(track)) {
    throw new Error(
      `"${track.name}" is UNVERIFIED — incomplete rights evidence. It can be pinned manually at your own liability, but the Director cannot approve it.`
    );
  }
  if (monetized && !isCommercialEligible(track)) {
    throw new Error(
      `"${track.name}" is not commercially eligible (${sanitizeLicenseCategory(track.licenseCategory)}${track.commercialUse ? "" : ", non-commercial claim"}${track.licenseExpiry ? ", license expired" : ""}) — a monetized video cannot approve it.`
    );
  }
  const abs = path.join(UPLOAD_ROOT, track.filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`"${track.name}"'s audio file is missing from storage — resolve the file before approving (the Director never applies a bed it cannot hear).`);
  }
  return {
    track,
    evidence: {
      category: sanitizeLicenseCategory(track.licenseCategory),
      licenseType: track.licenseType,
      licenseUrl: track.licenseUrl,
      attributionRequired: track.attributionRequired,
      attributionText: track.attributionText,
      fingerprint: track.fingerprint,
      territory: track.territory,
      verifiedAt: new Date().toISOString(),
    },
  };
}

/** Explicit approval — named user, timestamped, evidence receipted. The
 *  approved track MAY differ from the recommendation's top pick (the human
 *  decides; the record keeps both facts). */
export async function approveRecommendation(pickId: string, trackId: string, userId: string) {
  const record = await db.musicDirectorPick.findUnique({ where: { id: pickId } });
  if (!record) throw new Error("Recommendation record not found");
  if (record.status === "dismissed") throw new Error("This recommendation was dismissed — re-run the Director first");
  const { track, evidence } = await verifyForApproval(trackId, record.monetized);
  const updated = await db.musicDirectorPick.update({
    where: { id: pickId },
    data: {
      status: "approved",
      approvedTrackId: trackId,
      approvedBy: userId,
      approvedAt: new Date(),
      candidatesJson: JSON.stringify(
        (JSON.parse(record.candidatesJson) as DirectorCandidate[]).map((c) =>
          c.trackId === trackId ? { ...c, badge: rightsBadge(track) } : c
        )
      ),
    },
  });
  directorLog.info("music director approval recorded", {
    videoId: record.videoId,
    pickId,
    trackId,
    category: evidence.category,
  });
  return { record: updated, evidence, track };
}

/** Apply — the ONLY path from an approval to a render-side effect: the
 *  approved track is pinned onto the video row (musicTrackId), the record
 *  stamps appliedAt. Refuses anything but an approved record. */
export async function applyRecommendation(pickId: string, video: { id: string; musicTrackId: string | null }) {
  const record = await db.musicDirectorPick.findUnique({ where: { id: pickId } });
  if (!record) throw new Error("Recommendation record not found");
  if (record.status !== "approved" || !record.approvedTrackId) {
    throw new Error("Only an APPROVED recommendation can be applied — approve it first (the Director never applies an unapproved pick)");
  }
  if (record.videoId !== video.id) throw new Error("This recommendation belongs to a different video");
  // Re-verify AT APPLY time too (the record could have degraded between
  // approval and apply — the gate is cheap and the law is absolute).
  const approved = await db.musicTrack.findUnique({ where: { id: record.approvedTrackId } });
  if (!approved || !isRecommendable(approved)) {
    throw new Error("The approved track's rights record no longer verifies — the approval cannot apply");
  }
  await db.video.update({
    where: { id: video.id },
    data: { musicTrackId: record.approvedTrackId },
  });
  const updated = await db.musicDirectorPick.update({
    where: { id: pickId },
    data: { status: "applied", appliedAt: new Date() },
  });
  return { record: updated, appliedTrackId: record.approvedTrackId };
}

export async function dismissRecommendation(pickId: string) {
  const record = await db.musicDirectorPick.findUnique({ where: { id: pickId } });
  if (!record) throw new Error("Recommendation record not found");
  return await db.musicDirectorPick.update({
    where: { id: pickId },
    data: { status: "dismissed" },
  });
}

export async function latestRecommendation(videoId: string) {
  return await db.musicDirectorPick.findFirst({
    where: { videoId },
    orderBy: { createdAt: "desc" },
  });
}
