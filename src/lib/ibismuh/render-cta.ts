// Phase 4 (3-b) — the ONE render-CTA gate law.
//
// cb1d0aa left the render CTA gate duplicated: the Storyboard page's
// `boardRenderCta` re-stated the Render & Ship deck's `renderDisabledReason`
// inline with different copy AND a different renderMode source (it read the
// deck's local renderMode selector state instead of the standing DTO's
// `video.renderMode`) — two boolean laws that could disagree. This module is
// the single law both call sites consume: the BOOLEAN verdict comes from
// here, only the sentence length is a per-surface choice.
//
// The law (unchanged semantics, now stated once):
//   1. A story render needs scene art — unless the project renders as
//      Keynote slides (`renderMode === "slides"`), which designs its own
//      deck and skips the storyboard art gate entirely.
//   2. A render needs a voiceover — the mix clock every lane assembles
//      against.
// Advisory only: callers render the returned sentence to explain what
// unlocks the button; `null` means the gate is open.
//
// PURE — no imports, no state, no side effects. `video` is satisfied
// structurally (VideoDTO qualifies); both call sites pass the SAME object.

/** The gate's inputs — the standing video row (VideoDTO satisfies this). */
export interface RenderGateVideo {
  /** Storyboard art exists (scene-N images painted). */
  hasStoryboard: boolean;
  /** A voiceover WAV exists (the mix clock's source). */
  hasVoiceover: boolean;
  /** The standing render mode (the DTO's — never a local selector draft). */
  renderMode: string;
}

/**
 * Why the render CTA is locked, or null when it may start.
 *
 * @param video  the standing video row (both call sites pass the same DTO —
 *               one renderMode source, the deck's law).
 * @param opts.boardCopy  true → the Storyboard CTA's longer sentences (it has
 *               room to say where the fix lives); false/omitted → the deck's
 *               terse labels. The COPY varies; the boolean law never does.
 */
export function renderGateReason(
  video: RenderGateVideo,
  opts?: { boardCopy?: boolean }
): string | null {
  const boardCopy = opts?.boardCopy ?? false;
  // Gate 1 — scene art, with the slides bypass: Keynote slides design their
  // own deck, so storyboard art is optional there (the deck's own comment).
  if (!video.hasStoryboard && video.renderMode !== "slides") {
    return boardCopy
      ? "Paint the storyboard first — Generate storyboard renders the scene art"
      : "Generate the storyboard first";
  }
  // Gate 2 — the voiceover (the mix clock every lane assembles against).
  if (!video.hasVoiceover) {
    return boardCopy
      ? "Generate the voiceover first — the Inspector area writes the narration"
      : "Generate the voiceover first";
  }
  return null;
}
