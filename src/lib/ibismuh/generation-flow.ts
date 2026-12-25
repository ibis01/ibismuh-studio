import { isVideoType, LANE_CONTRACTS, type VideoType } from "./lane-contracts";
import type { WorkspaceAreaId } from "../store";

export type FlowStep = readonly [WorkspaceAreaId, string];
export const generationFlows: Record<VideoType, readonly FlowStep[]> = {
  classic: [
    ["director", "Review script"],
    ["inspector", "Record and package audio"],
  ],
  story: [
    ["director", "Review scenes"],
    ["storyboard", "Source visuals"],
    ["canvas", "Frame shots"],
    ["inspector", "Add voice"],
    ["timeline", "Preview and render"],
  ],
  whiteboard: [
    ["director", "Review narration"],
    ["storyboard", "Plan drawings and check strokes"],
    ["inspector", "Add voice"],
    ["timeline", "Preview and render"],
  ],
  graphics2d: [
    ["director", "Review beats"],
    ["storyboard", "Design graphics and motion"],
    ["inspector", "Add voice"],
    ["timeline", "Preview and render"],
  ],
  character: [
    ["director", "Review dialogue"],
    ["storyboard", "Check cast and poses"],
    ["canvas", "Review shots"],
    ["inspector", "Add voice"],
    ["timeline", "Preview and render"],
  ],
  slides: [
    ["director", "Review outline"],
    ["inspector", "Add narration"],
    ["timeline", "Set brand and render"],
    ["storyboard", "Review slides"],
    ["timeline", "Export deck video"],
  ],
  advertisement: [
    ["director", "Review brief"],
    ["storyboard", "Plan hook, offer and call to action"],
    ["inspector", "Add voice"],
    ["timeline", "Preview and render"],
  ],
  podcast: [
    ["director", "Review topic"],
    ["storyboard", "Plan speakers and turns"],
    ["inspector", "Check audio"],
    ["timeline", "Preview and render"],
  ],
};

// Shared renderers cannot identify a format by themselves. Retain an explicit
// choice only while it agrees with the current brief, including restored drafts.
// G5 (creation entry) — the character lane is only REAL once a cast member
// rides the brief: a character pick without a cast member IS a Scene story
// (the honest derivation the picker hint names out loud), at the highlight,
// the POSTed lane, and the workspace alike — never a silent mismatch. The
// early return predates that law (cffdda32) and silently kept the character
// pick pressed with no cast member; the cast check closes the gap.
export function generationLane(pick: unknown, format: string, mode: string, cast: boolean): VideoType {
  if (typeof pick === "string" && isVideoType(pick)) {
    const lane = LANE_CONTRACTS[pick];
    if (lane.format === format && lane.renderMode === mode && (pick !== "character" || cast)) return pick;
  }
  if (format === "script") return "classic";
  if (mode === "graphics") return "graphics2d";
  if (mode === "whiteboard" || mode === "slides") return mode;
  return mode === "kenburns" && cast ? "character" : "story";
}

export function compatibleLane(lane: VideoType, format: string, mode: string) {
  const contract = LANE_CONTRACTS[lane];
  return contract.format === format && contract.renderMode === mode ? lane : undefined;
}

export function requiresStudioPlan(lane: VideoType) {
  return lane === "advertisement" || lane === "podcast";
}
