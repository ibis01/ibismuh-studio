// WB-M6 (master plan Phase 6, workstream C) — the director's FILM-SENSE
// NOTES. Pure: derived LIVE from the finished doc on every read — nothing
// is stored, nothing rides the meta block (the meta law), nothing mutates.
// The AI Director's two production-quality duties, deterministic and honest:
//
//   1. THE PER-SCENE VISUAL PURPOSE — which lane leads the scene and what
//      that lane is FOR (establish / tell / underline / make-concrete /
//      carry). Derived from the placements' own ids — the same vocabulary
//      the director lanes (mark-director) and the planners (wb-title-,
//      char-, fx-, counter-display-*) already speak.
//   2. THE REPETITION GUARD — the film-sense law: the same picture scene
//      after scene is a LOST AUDIENCE. A run of consecutive scenes led by
//      the same asset, or consecutive scenes boarding the SAME shape (the
//      same asset multiset), earns a note with the exact scenes and ids —
//      an advisory for the creator, never an automatic rewrite (the doc is
//      the source of truth; advice is not a mutation).
//
// Same discipline as directorRecordsForProject: pure + deterministic, the
// evidence names the real ids, and an honest absence is not a fabricated
// note.

import type { WhiteboardScene } from "./storyboard";

// ---------------------------------------------------------------------------
// Lane families (the ONE vocabulary the planners and the director share)
// ---------------------------------------------------------------------------

export type SceneLaneFamily = "title" | "cast" | "mark" | "counter" | "library" | "hand";

/** Classify an asset id into its lane family. Pure. */
export function sceneLaneFamily(assetId: string): SceneLaneFamily {
  if (assetId.startsWith("hand-")) return "hand";
  if (assetId.startsWith("wb-title-")) return "title";
  if (assetId.startsWith("char-")) return "cast";
  if (assetId.startsWith("fx-")) return "mark";
  if (assetId === "counter-display-blank" || assetId.startsWith("wb-digit-")) return "counter";
  return "library";
}

const FAMILY_PURPOSE: Record<Exclude<SceneLaneFamily, "hand">, string> = {
  title: "establishes the scene's claim on the board",
  cast: "tells it through the cast",
  mark: "underlines the emotional beat",
  counter: "makes the number concrete",
  library: "carries the narration's picture",
};

const FAMILY_LABEL: Record<Exclude<SceneLaneFamily, "hand">, string> = {
  title: "The title card",
  cast: "The cast",
  mark: "An emotion mark",
  counter: "The counter",
  library: "A library asset",
};

export interface ScenePurpose {
  sceneId: string;
  sceneIndex: number;
  /** The lane family that LEADS the scene (first meaningful placement). */
  leads: Exclude<SceneLaneFamily, "hand">;
  /** The derived purpose line. */
  purpose: string;
  /** The leading asset id — the evidence. */
  assetId: string;
}

/** Derive one scene's visual purpose. The scene's FIRST meaningful
 *  placement (placement order; the hand is structural and never leads)
 *  is the lead. A placementless scene reports honestly as library-led on
 *  nothing — null (nothing boarded, nothing to claim). Pure. */
export function scenePurpose(scene: WhiteboardScene, sceneIndex: number): ScenePurpose | null {
  const ordered = [...scene.placements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const pl of ordered) {
    const family = sceneLaneFamily(pl.assetId);
    if (family === "hand") continue;
    return {
      sceneId: scene.id,
      sceneIndex,
      leads: family,
      purpose: `${FAMILY_LABEL[family]} leads; the scene ${FAMILY_PURPOSE[family]}.`,
      assetId: pl.assetId,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// The repetition guard — the film-sense law
// ---------------------------------------------------------------------------

export interface RepetitionNote {
  kind: "same-lead-asset" | "same-board-shape";
  /** The scene indexes the note covers (ascending, consecutive). */
  sceneIndexes: number[];
  /** The evidence: the repeated lead ids (kind 1) or the shared shape's
   *  asset multiset (kind 2). */
  assetIds: string[];
  message: string;
}

/** The same lead asset across this many consecutive scenes earns a note
 *  (3+ is a pattern; 2 is a rhythm). */
export const REPETITION_RUN_THRESHOLD = 3;

/** The guard: scan the project's scenes and report the repetitive visual
 *  patterns. Two detectors, both honest:
 *
 *    kind "same-lead-asset" — a run of ≥ REPETITION_RUN_THRESHOLD
 *      consecutive scenes led by the SAME asset id.
 *    kind "same-board-shape" — consecutive scenes whose placements are the
 *      SAME asset multiset (the same picture twice in a row).
 *
 *  Placementless scenes are skipped (they break runs honestly). Pure +
 *  deterministic; the evidence names the real ids. */
export function repetitionNotes(scenes: readonly WhiteboardScene[]): RepetitionNote[] {
  const notes: RepetitionNote[] = [];
  const purposes: (ScenePurpose | null)[] = scenes.map((s, i) => scenePurpose(s, i));

  // Detector 1 — the same-lead run.
  let runStart = -1;
  let runAsset = "";
  const flushRun = (endExclusive: number) => {
    if (runStart >= 0 && endExclusive - runStart >= REPETITION_RUN_THRESHOLD) {
      const indexes = purposes
        .slice(runStart, endExclusive)
        .filter((p): p is ScenePurpose => p !== null)
        .map((p) => p.sceneIndex);
      notes.push({
        kind: "same-lead-asset",
        sceneIndexes: indexes,
        assetIds: [runAsset],
        message: `Scenes ${indexes[0] + 1}–${indexes[indexes.length - 1] + 1} all lead with ${runAsset} — vary the visual pattern (swap the lead, change the layout, or let another lane carry one of them).`,
      });
    }
    runStart = -1;
    runAsset = "";
  };
  for (let i = 0; i < purposes.length; i++) {
    const p = purposes[i];
    if (p === null) {
      flushRun(i);
      continue;
    }
    if (p.assetId === runAsset) continue;
    flushRun(i);
    runStart = i;
    runAsset = p.assetId;
  }
  flushRun(purposes.length);

  // Detector 2 — the same shape back-to-back (the same picture twice).
  const shapeOf = (scene: WhiteboardScene): string =>
    JSON.stringify([...scene.placements].map((pl) => pl.assetId).sort());
  for (let i = 1; i < scenes.length; i++) {
    const a = scenes[i - 1];
    const b = scenes[i];
    if (a.placements.length === 0 || b.placements.length === 0) continue;
    if (shapeOf(a) === shapeOf(b)) {
      const ids = [...new Set([...b.placements].map((pl) => pl.assetId))].sort();
      notes.push({
        kind: "same-board-shape",
        sceneIndexes: [i - 1, i],
        assetIds: ids,
        message: `Scenes ${i} and ${i + 1} board the same picture (${ids.join(", ")}) — vary one of them or the audience sees the same frame twice.`,
      });
    }
  }
  return notes;
}
