// story-preview-camera.ts — KB-04 preview/export parity helper.
//
// runRenderJob (pipeline.ts) resolves a Story scene's camera when the scene's
// bound image resolves to an approved library row that carries a focal region
// and real dimensions: the KB-03 seam `cameraForResolvedStoryAsset` re-plans
// only the planner's default camera. This module mirrors that decision for
// the BROWSER preview with the same pure seam and the same inputs, so preview
// and export consume the same effective motion plan. Pure — no React, no db.

import { cameraForResolvedStoryAsset, type CameraRect } from "./kenburns-quality";

export interface StoryAssetCameraMeta {
  id: string;
  width: number;
  height: number;
  focalRegion?: string;
}

export interface StoryPreviewCameraInput {
  /** Resolved lane type (registry) — the KB-03 seam is story-only. */
  lane: string;
  /** Whether the scene has a bound image asset (mirror of the render-time
   * AssetRecord lookup `img-<sceneId>`). */
  hasBoundImage: boolean;
  /** The lane-doc camera the plan carries (start/end/easing) or null. */
  camera: { start: CameraRect; end: CameraRect; easing: "smooth" | "linear" } | null | undefined;
  sceneIndex: number;
  visualIntent: string;
  narration: string;
  /** The scene's approved library asset metadata (focal + real dimensions). */
  selectedAsset: StoryAssetCameraMeta | null | undefined;
  planWidth: number;
  planHeight: number;
}

/** Resolve the effective camera for one Story scene — identical inputs and
 * identical guard order to runRenderJob's block. */
export function resolveStoryPreviewCamera(input: StoryPreviewCameraInput): { start: CameraRect; end: CameraRect; easing: "smooth" | "linear" } | null {
  const current = input.camera ?? null;
  if (input.lane !== "story") return current;
  if (!input.hasBoundImage) return current;
  const meta = input.selectedAsset;
  if (!meta || typeof meta.focalRegion !== "string" || !meta.width || !meta.height) return current;
  return (
    cameraForResolvedStoryAsset({
      existingCamera: current,
      sceneIndex: input.sceneIndex,
      shotBrief: `${input.visualIntent} ${input.narration}`,
      focalRegion: meta.focalRegion,
      sourceWidth: meta.width,
      sourceHeight: meta.height,
      outputAspect: input.planWidth / input.planHeight,
    }) ?? current
  );
}
