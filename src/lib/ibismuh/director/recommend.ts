// director/recommend.ts — THE ENGINE RECOMMENDATION SEAM (ADR 0003, Gate D).
//
// PURE: reads ONLY the lane registry's declarations (engineCapabilities,
// capabilities, supportedAspects) — no provider calls, no hardcoded
// genre→lane table, no IO, no DB. The brief side carries typed signals the
// creation surfaces already hold; the lane side is scored exclusively by
// what the registry DECLARES, so a new engine with declared capabilities is
// recommendable without touching this file (that is the Gate-D half of the
// Gate-H touch-set law).
//
// THE LAWS:
//   * advisory by construction — the result is a ranked view of the FULL
//     registry plus reasons; nothing here can apply, mutate, or default a
//     choice (the create routes' admission laws are untouched — the user's
//     explicit pick is the only authority, master prompt §6);
//   * every scoreboard point cites the declaration that earned or lost it —
//     a reason that cannot name a registry truth is a bug;
//   * the no-signal fallback is DECLARED (the honest "no recommendation"
//     answer) — never a fake ranking from nothing;
//   * provider costs are stated, never hidden: every recommendation carries
//     the lane's declared provider slice.
//
// Text-based intent inference is deliberately NOT part of v1 — it belongs
// to the Director's vocabulary work (roadmap Phase 5+). The signal set is
// closed and typed; new signals arrive as explicit brief fields.

import { LANE_CONTRACTS, LANE_ORDER, type VideoType } from "../lane-contracts";

/** The typed signals a creation surface can declare about the brief. Every
 *  signal is OPTIONAL — an absent signal contributes nothing. */
export interface RecommendationBrief {
  /** A cast member rides this brief — the native-rig lanes can perform it. */
  hasCastCharacter?: boolean;
  /** The creator wants image-free delivery (zero image-generation costs). */
  preferNoImageCosts?: boolean;
  /** The requested delivery aspect — lanes declare what they can render. */
  aspect?: "16:9" | "9:16" | "1:1";
}

export interface LaneRecommendation {
  lane: VideoType;
  /** 0..100 — the explainable fit of DECLARED capabilities to the signals. */
  score: number;
  /** Every entry cites the registry declaration that earned/lost the points. */
  reasons: string[];
  /** The honest provider-cost statement (the registry's provider slice). */
  requiresProvider: readonly string[];
  /** Present when an aspect signal was given: can the lane render it at all? */
  aspectSupported?: boolean;
}

export interface RecommendationResult {
  /** Ranked best-first; ALL lanes are always present (a lane excluded by
   *  geometry carries score 0 and its reason) — the UI renders the full
   *  registry; the ranking only reorders it, never removes. */
  recommendations: LaneRecommendation[];
  /** Non-empty when no signal differentiated anything — the declared
   *  no-recommendation fallback. */
  notes: string[];
}

const WEIGHTS = { castRig: 40, imageFree: 40, aspectFit: 20 } as const;

export function recommendLanes(brief: RecommendationBrief): RecommendationResult {
  const notes: string[] = [];
  const signalCount =
    (brief.hasCastCharacter ? 1 : 0) + (brief.preferNoImageCosts ? 1 : 0) + (brief.aspect ? 1 : 0);

  const recommendations: LaneRecommendation[] = LANE_ORDER.map((id) => {
    const c = LANE_CONTRACTS[id];
    const reasons: string[] = [];
    let score = 0;

    if (brief.hasCastCharacter) {
      if (c.capabilities.includes("native-rig")) {
        score += WEIGHTS.castRig;
        reasons.push(
          `+${WEIGHTS.castRig}: your cast character can be performed pose-by-pose — the ${id} lane declares the native-rig capability`,
        );
      } else {
        reasons.push("+0: no native-rig declaration — your cast character rides as storyboard art here, not a rig performance");
      }
    }

    if (brief.preferNoImageCosts) {
      if (c.capabilities.includes("image-free-render")) {
        score += WEIGHTS.imageFree;
        reasons.push(`+${WEIGHTS.imageFree}: renders with zero image-generation costs (declared image-free-render)`);
      } else if (c.engineCapabilities.requiresProvider.includes("image-provider")) {
        reasons.push("+0: requires an image provider for full fidelity (declared) — metered cost");
      }
    }

    let aspectSupported: boolean | undefined;
    if (brief.aspect) {
      aspectSupported = c.supportedAspects.includes(brief.aspect);
      if (aspectSupported) {
        score += WEIGHTS.aspectFit;
        reasons.push(`+${WEIGHTS.aspectFit}: renders ${brief.aspect} (declared supportedAspects)`);
      } else {
        reasons.push(`+0: cannot render ${brief.aspect} — the lane declares only ${c.supportedAspects.join(", ")}`);
      }
    }

    return {
      lane: id,
      score,
      reasons,
      requiresProvider: [...c.engineCapabilities.requiresProvider],
      ...(brief.aspect ? { aspectSupported } : {}),
    };
  });

  if (signalCount === 0) {
    notes.push(
      "No distinguishing signals on the brief — every lane ranks equal and your explicit pick is the authority. Signals the recommendation reads: a chosen cast member, an image-cost preference, a delivery aspect.",
    );
  }

  const ranked = [...recommendations].sort((a, b) => b.score - a.score);
  return { recommendations: ranked, notes };
}

/** The advisory guard for a UI: does the brief produce a DIFFERENTIATED
 *  recommendation (a real best pick to surface) or the honest no-signal
 *  fallback? A tie at the top is NOT a recommendation. */
export function hasDifferentiatedRecommendation(result: RecommendationResult): boolean {
  if (result.notes.length > 0) return false;
  const [top, second] = result.recommendations;
  return top.score > 0 && top.score > second.score;
}
