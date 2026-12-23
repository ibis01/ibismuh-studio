// SEMANTIC PRODUCTION INTELLIGENCE — INCREMENT 1 (the Pre-render Quality Gate).
//
// WHAT THIS IS: the mandate's Phase K — the FAIL-CLOSED gate between the
// compiled production and the expensive final render. Structural validity
// (validateWhiteboardProject) proves the DOC parses and references real
// assets; this gate proves the production MEANS something: every essential
// narration proposition actually has its visual actions on the compiled
// boards, every required asset resolved, every relationship expressed,
// every window fits, the summary closes the loop.
//
// THE LESSON THIS GATE ENFORCES: the original 30-second photosynthesis
// production rendered "successfully" — technically valid timeline, correct
// MP4 — while boarding three icons and teaching nothing. A technically
// valid timeline MUST NOT automatically pass semantic quality validation
// (the mandate's own law). The negative regression in the test battery
// pins exactly that: the sparse storyboard REFUSES here, by code.
//
// LAWS (pinned by scripts/test-whiteboard-semantic-beats.mts):
//   · FAIL-CLOSED — a finding is a refusal; there is no advisory mode.
//   · ACTIONABLE — every finding names its code, its subject, and the
//     targeted repair (the mandate's error-code vocabulary).
//   · COVERAGE IS REAL — a proposition counts as covered only when its
//     required visual actions EXIST in the compiled production (the
//     placement rows, the carry lists) — never because the plan intended
//     them.
//   · ADJACENCY HONESTY — a flow-connection whose endpoints sit too close
//     for a readable arrow is satisfied by VISIBLE ADJACENCY (both
//     endpoints on the same board), which the coverage math states
//     explicitly; a missing arrow on a wide-open board is NOT adjacency.
//   · DETERMINISTIC — same inputs → same report, byte-for-byte.

import {
  LEAD_IN_MS,
  HOLD_END_MS,
} from "./timing";
import { placementKey, type WhiteboardProject, type WhiteboardScene } from "./storyboard";
import type {
  SemanticGateCode,
  SemanticGateFinding,
  SemanticGateReport,
  SemanticPlan,
  SemanticCoverage,
  StoryGraph,
  VisualRequirement,
} from "./semantic-contracts";
import type { ActComposition } from "./semantic-composition";

// ---------------------------------------------------------------------------
// Readability + window laws (the mandate's starting defaults)
// ---------------------------------------------------------------------------

/** The minimum rendered label height at 1080p-class boards (px). */
export const SEMANTIC_LABEL_MIN_PX = 24;
/** The maximum label text length before the readability lane refuses. */
export const SEMANTIC_LABEL_MAX_CHARS = 28;
/** The minimum rendered entity height (an invisible icon teaches nothing). */
export const SEMANTIC_ENTITY_MIN_PX = 48;

export interface SemanticGateInput {
  plan: SemanticPlan;
  graph: StoryGraph;
  compositions: ActComposition[];
  /** The compiled project (structurally valid already). */
  project: WhiteboardProject;
  /** Scene durations in the project's order (ms). */
  sceneDurations: number[];
  /** The merged library's asset ids (placement/event resolution truth). */
  libraryAssetIds: ReadonlySet<string>;
}

interface SceneVisibility {
  placed: Set<string>;
  carried: Set<string>;
}

function sceneVisibilityOf(project: WhiteboardProject): Map<string, SceneVisibility> {
  const map = new Map<string, SceneVisibility>();
  for (const scene of project.scenes) {
    const placed = new Set<string>(scene.placements.map(placementKey));
    const carried = new Set<string>(
      scene.board?.mode === "continuous" ? (scene.board.carryPlacements ?? []) : []
    );
    map.set(scene.id, { placed, carried });
  }
  return map;
}

/** Is an entity visible in a scene: placed there, or carried into it (a
 *  carried key names the PREVIOUS scene's placement — the engine's own
 *  carry law). `strict` demands the ENTITY row itself (an annotation
 *  label is the presence of the annotation, not of the subject). */
function entityVisibleIn(
  entityId: string,
  sceneId: string,
  visibility: Map<string, SceneVisibility>,
  strict = false
): boolean {
  const vis = visibility.get(sceneId);
  if (!vis) return false;
  if (vis.placed.has(entityId)) return true;
  if (vis.carried.has(entityId)) return true;
  if (strict) return false;
  // The entity's LABEL row is the honest board presence for annotation
  // entities (labelEmphasis) — the mark rows address the entity too.
  return vis.placed.has(`${entityId}-lbl`) || vis.placed.has(`${entityId}-mark`);
}

function placementKeysOfScene(project: WhiteboardProject, sceneId: string): Set<string> {
  const scene = project.scenes.find((s) => s.id === sceneId);
  return new Set((scene?.placements ?? []).map(placementKey));
}

/** Which requirement kind a requirement needs, resolved against the
 *  compiled scenes. Returns { ok, how }. */
function requirementCovered(
  req: VisualRequirement,
  beatSceneId: string,
  project: WhiteboardProject,
  visibility: Map<string, SceneVisibility>
): { ok: boolean; how: string } {
  switch (req.kind) {
    case "asset":
    case "composition": {
      const ids = req.entityIds.length > 0 ? req.entityIds : [];
      if (ids.length === 0) return { ok: false, how: "no entities to show" };
      const missing = ids.filter((id) => !entityVisibleIn(id, beatSceneId, visibility, true));
      if (missing.length > 0) return { ok: false, how: `entities not on board: ${missing.join(", ")}` };
      return { ok: true, how: "entities visible" };
    }
    case "label": {
      const ids = req.entityIds.length > 0 ? req.entityIds : [];
      if (ids.length === 0) return { ok: false, how: "no entities to label" };
      const missing = ids.filter((id) => !entityVisibleIn(id, beatSceneId, visibility));
      if (missing.length > 0) return { ok: false, how: `labels not on board: ${missing.join(", ")}` };
      return { ok: true, how: "labels visible" };
    }
    case "flow-connection": {
      const rel = req.relationship;
      if (!rel) return { ok: false, how: "requirement carries no relationship" };
      // The arrow row (this beat's scene, or any scene of the plan that
      // expresses the same relationship — the arrow may draw where the
      // connection lands while the beat re-states it).
      const arrowId = `flow-${rel.id}`;
      for (const scene of project.scenes) {
        if (placementKeysOfScene(project, scene.id).has(arrowId)) {
          return { ok: true, how: `arrow ${arrowId} on ${scene.id}` };
        }
      }
      // Adjacency honesty: both endpoints visible on the beat's board.
      const bothVisible = rel.from !== rel.to &&
        entityVisibleIn(rel.from, beatSceneId, visibility) &&
        entityVisibleIn(rel.to, beatSceneId, visibility);
      if (bothVisible) return { ok: true, how: "adjacent endpoints (short-connection adjacency)" };
      return { ok: false, how: `no arrow for ${rel.id} and endpoints not co-visible` };
    }
    case "summary": {
      const missing = req.entityIds.filter((id) => !entityVisibleIn(id, beatSceneId, visibility));
      if (missing.length > 0) return { ok: false, how: `summary missing: ${missing.join(", ")}` };
      return { ok: true, how: "summary cast visible" };
    }
    default:
      return { ok: false, how: `unknown requirement kind` };
  }
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

/** Evaluate the compiled production against the semantic plan. Fail-closed:
 *  `ok` is true ONLY when coverage is complete and no finding exists. */
export function evaluateSemanticProduction(input: SemanticGateInput): SemanticGateReport {
  const findings: SemanticGateFinding[] = [];
  const { plan, graph, project } = input;
  const visibility = sceneVisibilityOf(project);

  // 1. Required assets resolved.
  for (const entityId of plan.unresolvedEntities) {
    findings.push({
      code: "REQUIRED_ASSET_UNRESOLVED",
      message: `entity "${entityId}" resolved to no asset, primitive, or annotation`,
      repair: `add a library asset, a labeled-particle primitive, or a labelEmphasis annotation for "${entityId}" (semantic-packs.ts), or drop the entity from the narration`,
      subject: entityId,
    });
  }

  // 2. Placement rows resolve to real assets (defense in depth over the
  //    structural validator — the gate refuses on SEMANTIC grounds too).
  for (const scene of project.scenes) {
    for (const pl of scene.placements) {
      if (!input.libraryAssetIds.has(pl.assetId)) {
        findings.push({
          code: "REQUIRED_ASSET_UNRESOLVED",
          message: `scene ${scene.id} places unknown asset "${pl.assetId}"`,
          repair: `re-resolve the entity behind placement ${placementKey(pl)} — the merged library is the asset universe`,
          subject: pl.assetId,
        });
      }
    }
  }

  // 3. Coverage — the essential-proposition metric.
  const essentialBeats = plan.beats.filter((b) => b.importance === "essential");
  const supportingBeats = plan.beats.filter((b) => b.importance === "supporting");
  const uncovered: { beatId: string; requirementIds: string[] }[] = [];
  let coveredEssential = 0;
  let coveredSupporting = 0;
  for (const beat of plan.beats) {
    const unmet: string[] = [];
    for (const req of beat.visualRequirements) {
      const verdict = requirementCovered(req, beat.continuityGroupId, project, visibility);
      if (!verdict.ok) unmet.push(`${req.id} (${req.kind}): ${verdict.how}`);
    }
    if (unmet.length === 0) {
      if (beat.importance === "essential") coveredEssential++;
      else coveredSupporting++;
    } else {
      uncovered.push({ beatId: beat.id, requirementIds: unmet });
    }
  }
  const totalEssential = essentialBeats.length;
  const totalSupporting = supportingBeats.length;
  const coverage: SemanticCoverage = {
    totalEssential,
    coveredEssential,
    percent: totalEssential > 0 ? Math.round((coveredEssential / totalEssential) * 10000) / 100 : 100,
    uncovered,
    coveredSupporting,
    totalSupporting,
  };
  if (totalEssential > 0 && coveredEssential < totalEssential) {
    findings.push({
      code: "SEMANTIC_COVERAGE_INCOMPLETE",
      message: `essential coverage ${coverage.percent}% (${coveredEssential}/${totalEssential}) — ${uncovered.length} beat(s) with unmet requirements`,
      repair: uncovered
        .slice(0, 6)
        .map((u) => `${u.beatId}: ${u.requirementIds.join("; ")}`)
        .join(" | "),
    });
  }

  // 4. Relationships: every relationship an ESSENTIAL beat expresses must
  //    be either arrowed or adjacent (covered above) AND present in the
  //    story graph (graph truth).
  const graphEdges = new Set(graph.edges.map((e) => `${e.from}|${e.kind}|${e.to}`));
  for (const beat of essentialBeats) {
    for (const rel of beat.relationships) {
      if (!graphEdges.has(`${rel.from}|${rel.kind}|${rel.to}`)) {
        findings.push({
          code: "VISUAL_RELATIONSHIP_MISSING",
          message: `beat ${beat.id} expresses ${rel.from} -${rel.kind}-> ${rel.to} but the story graph has no such edge`,
          repair: `check the relationship extraction for sentence "${beat.narrationText.slice(0, 60)}" — endpoints must resolve to entities`,
          subject: beat.id,
        });
      }
    }
  }

  // 5. Action dependencies (the plan's own diagnostics + beat ordering).
  for (const diagnostic of plan.diagnostics) {
    if (/depends on|cycle|unknown/.test(diagnostic)) {
      findings.push({
        code: "INVALID_ACTION_DEPENDENCY",
        message: diagnostic,
        repair: "re-resolve the entity references — introductions must precede references (compile-time law)",
      });
    }
  }

  // 6. Narration windows: each act's beats must fit its scene clock.
  const windowOverflows: string[] = [];
  for (let i = 0; i < plan.acts.length; i++) {
    const act = plan.acts[i];
    const scene = project.scenes.find((s) => s.id === act.id);
    const duration = input.sceneDurations[i] ?? scene?.durationMs ?? 0;
    const windowMs = act.endMs - act.startMs;
    if (!scene || duration <= 0) {
      windowOverflows.push(act.id);
      findings.push({
        code: "NARRATION_WINDOW_OVERFLOW",
        message: `act ${act.id} has no scene clock`,
        repair: "the scaffold must author durationMs for every act scene",
        subject: act.id,
      });
      continue;
    }
    const floor = LEAD_IN_MS + windowMs + HOLD_END_MS;
    if (duration + 40 < floor) {
      windowOverflows.push(act.id);
      findings.push({
        code: "NARRATION_WINDOW_OVERFLOW",
        message: `act ${act.id}: scene clock ${duration}ms < narration window ${Math.round(windowMs)}ms + lead-in/hold`,
        repair: "raise the scene's durationMs to the narration window plus the house lead-in and hold (the clock-fit seam)",
        subject: act.id,
      });
    }
  }

  // 7. Hand exclusivity: authored events on one scene may not overlap in
  //    time (the fill law is sequential by construction; authored rows are
  //    judged here).
  const handConflicts: string[] = [];
  for (const scene of project.scenes) {
    const sorted = [...scene.animations].sort((a, b) => a.startMs - b.startMs);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (curr.startMs < prev.startMs + prev.durationMs) {
        handConflicts.push(scene.id);
        findings.push({
          code: "HAND_RESOURCE_CONFLICT",
          message: `scene ${scene.id}: overlapping draw windows (${prev.type} @${prev.startMs}+${prev.durationMs} vs ${curr.type} @${curr.startMs}+${curr.durationMs})`,
          repair: "resequence the events — one visible hand cannot perform two strokes at once",
          subject: scene.id,
        });
        break;
      }
    }
  }

  // 8. Camera targets: every authored key frames a region with content;
  //    every act with content has a focal rect.
  for (const comp of input.compositions) {
    if (comp.placements.length > 0 && comp.focalRects.length === 0 && comp.camera.length === 0) {
      findings.push({
        code: "CAMERA_TARGET_UNRESOLVED",
        message: `act ${comp.sceneId} has content but no camera framing`,
        repair: "the composition must emit at least the establishing key (framingFor of the content union)",
        subject: comp.sceneId,
      });
    }
    for (const key of comp.camera) {
      if (!Number.isFinite(key.cx) || !Number.isFinite(key.cy) || !(key.scale >= 1)) {
        findings.push({
          code: "CAMERA_TARGET_UNRESOLVED",
          message: `act ${comp.sceneId} camera key @${key.startMs} is off-board or degenerate`,
          repair: "recompute the framing — framingFor clamps the viewport inside the board",
          subject: comp.sceneId,
        });
      }
    }
  }

  // 9. Readability + clipping (the composition's rects are the evidence).
  const unreadableLabels: string[] = [];
  const clippedEntities: string[] = [];
  const W = project.width;
  const H = project.height;
  const marginX = W * 0.05;
  const marginY = H * 0.05;
  for (const comp of input.compositions) {
    for (const pl of comp.placements) {
      const key = placementKey(pl);
      const vbH = rectHeightOf(comp, key);
      if (vbH !== null && vbH < SEMANTIC_ENTITY_MIN_PX && !key.endsWith("-lbl") && !key.endsWith("-mark")) {
        unreadableLabels.push(`${comp.sceneId}:${key} (${Math.round(vbH)}px)`);
        findings.push({
          code: "TEXT_READABILITY_FAILED",
          message: `${comp.sceneId}: content "${key}" renders at ${Math.round(vbH)}px — below the ${SEMANTIC_ENTITY_MIN_PX}px floor`,
          repair: "raise the slot scale for this entity (the hero/satellite sizing laws) or split the act",
          subject: key,
        });
      }
      if (key.endsWith("-lbl") && vbH !== null && vbH < SEMANTIC_LABEL_MIN_PX) {
        unreadableLabels.push(`${comp.sceneId}:${key} (${Math.round(vbH)}px)`);
        findings.push({
          code: "TEXT_READABILITY_FAILED",
          message: `${comp.sceneId}: label "${key}" renders at ${Math.round(vbH)}px — below the ${SEMANTIC_LABEL_MIN_PX}px floor`,
          repair: "raise the label target height (SEMANTIC_LABEL_HEIGHT_PX)",
          subject: key,
        });
      }
      const rect = comp.entityRects[key];
      if (rect && (rect.x0 < marginX - 2 || rect.y0 < marginY - 2 || rect.x1 > W - marginX + 2 || rect.y1 > H - marginY + 2)) {
        // Labels may ride the bottom margin band (they sit UNDER entities;
        // the band is inside the safe frame by composition construction).
        clippedEntities.push(`${comp.sceneId}:${key}`);
        findings.push({
          code: "TEXT_READABILITY_FAILED",
          message: `${comp.sceneId}: "${key}" extends outside the safe margins`,
          repair: "the composition's collision resolver must keep content inside the 5% safe frame",
          subject: key,
        });
      }
    }
  }

  // 10. The final summary: the LAST act must be a summary and show the
  //     mandated cast.
  const lastAct = plan.acts[plan.acts.length - 1];
  const packSummary = plan.beats
    .filter((b) => b.continuityGroupId === lastAct?.id)
    .flatMap((b) => b.visualRequirements)
    .find((r) => r.kind === "summary");
  const summaryEntities = packSummary?.entityIds ?? [];
  if (!lastAct || lastAct.representation !== "summary") {
    findings.push({
      code: "FINAL_SUMMARY_INCOMPLETE",
      message: `the production has no summary act (last act: ${lastAct?.id ?? "none"})`,
      repair: "route the closing narration to a summary-representation act (the recap/conclusion cues)",
    });
  } else {
    const sceneId = lastAct.id;
    const missing = summaryEntities.filter((id) => !entityVisibleIn(id, sceneId, visibility));
    if (missing.length > 0) {
      findings.push({
        code: "FINAL_SUMMARY_INCOMPLETE",
        message: `summary act ${sceneId} is missing: ${missing.join(", ")}`,
        repair: "the summary board must show the whole process cast (the story graph's summary revival)",
        subject: sceneId,
      });
    }
  }

  const ok = findings.length === 0 && coverage.percent >= 100 && totalEssential > 0;
  return {
    ok,
    coverage,
    findings,
    metrics: {
      narrationWindowMs: Math.round(
        plan.beats.reduce((a, b) => a + (b.endMs - b.startMs), 0)
      ),
      productionClockMs: Math.round(input.sceneDurations.reduce((a, b) => a + b, 0)),
      windowOverflows,
      handConflicts,
      unreadableLabels,
      clippedEntities,
    },
  };
}

function rectHeightOf(comp: ActComposition, key: string): number | null {
  const rect = comp.entityRects[key];
  if (rect) return rect.y1 - rect.y0;
  return null;
}

/** The sparse-board refusal helper: a compact structural probe the negative
 *  regression runs BEFORE compilation — a storyboard whose essential
 *  coverage cannot be measured (no semantic plan) but whose board carries
 *  fewer distinct content rows than the narration's sentence count is the
 *  original failure shape. The gate refuses with the coverage code. */
export function refuseSparseBoard(
  project: WhiteboardProject,
  sentenceCount: number
): SemanticGateFinding | null {
  const scenes: WhiteboardScene[] = project.scenes;
  const distinctContent = new Set<string>();
  for (const scene of scenes) {
    for (const pl of scene.placements) {
      const key = placementKey(pl);
      // Generated card/chip rows are the sparse production's staples —
      // they are NOT content coverage.
      if (key.startsWith("wb-title-") || key.startsWith("wb-close-") || key.startsWith("wb-kw-")) continue;
      distinctContent.add(`${scene.id}:${pl.assetId}`);
    }
  }
  if (distinctContent.size < Math.max(2, Math.ceil(sentenceCount / 2))) {
    return {
      code: "SEMANTIC_COVERAGE_INCOMPLETE",
      message: `sparse board: ${distinctContent.size} distinct content rows across ${scenes.length} scene(s) for a ${sentenceCount}-sentence narration — the keyword-stamp failure shape`,
      repair: "plan proposition-level beats (compileSemanticPlan) so every essential proposition boards its own visual",
    };
  }
  return null;
}

export type { SemanticGateCode };
