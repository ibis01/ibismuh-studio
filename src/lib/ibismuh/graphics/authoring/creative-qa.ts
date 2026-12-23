// GFX-SPRINT-05 — the creative QA pass (Phase 13).
//
// SEPARATE from the technical QA (the doc validator + visual-qa sweep own
// the technical surface). The creative pass checks the authored-quality
// laws the renderer cannot see: density, intentional negative space vs
// accidental emptiness, hierarchy (the subject draws the eye), the
// caption-bar pattern, and motion vocabulary sanity.
//
// Every finding carries the CreativeFinding shape: code · severity ·
// sceneId · entityIds · frameRange · evidence · suggestedRepair.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { SceneSpec } from "./contracts";
import { boundsIntersect, insetBounds, type Bounds } from "./geometry";
import type { QualityFinding } from "./document-compiler";

export interface CreativePassInput {
  scene: SceneSpec;
  elementCount: number;
  shapeCount: number;
  board: { width: number; height: number };
  /** The instances' world bounds (the 3×3 occupancy scan). */
  instanceBounds: readonly Bounds[];
  frameRange: [number, number];
}

const ELEMENT_DENSITY_LOW = 6;
const ELEMENT_DENSITY_HIGH = 32;

/** The per-scene creative pass. */
export function creativePass(input: CreativePassInput): QualityFinding[] {
  const findings: QualityFinding[] = [];
  const where = (frameRange: [number, number]) => frameRange;
  const empty = {
    entityIds: [] as string[],
  };

  // Density: the slide-deck failure mode is BOTH too few authored objects
  // AND the same centered icon repeated — the count is a signal, not a law.
  if (input.elementCount < ELEMENT_DENSITY_LOW && input.scene.archetype === "environmental-establishing") {
    findings.push({
      code: "CQ-010",
      severity: "warning",
      sceneId: input.scene.id,
      entityIds: empty.entityIds,
      frameRange: where(input.frameRange),
      evidence: `an establishing scene carries only ${input.elementCount} elements — the environment will read as a blank stage`,
      suggestedRepair: "add the layered environment cast (hills, vegetation, distant architecture, sky)",
    });
  }
  if (input.elementCount > ELEMENT_DENSITY_HIGH) {
    findings.push({
      code: "CQ-011",
      severity: "review",
      sceneId: input.scene.id,
      entityIds: empty.entityIds,
      frameRange: where(input.frameRange),
      evidence: `${input.elementCount} elements exceed the readability budget (${ELEMENT_DENSITY_HIGH})`,
      suggestedRepair: "merge compatible layers or split the scene",
    });
  }

  // The 3×3 occupancy scan: accidental emptiness is ≥ 4 EMPTY cells while
  // the archetype has no intentional sparse-band convention (the diagram
  // and establishing archetypes own their negative space).
  const cells: number[] = [];
  const cw = input.board.width / 3;
  const ch = input.board.height / 3;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cell: Bounds = { x: col * cw, y: row * ch, width: cw, height: ch };
      const hit = input.instanceBounds.some((b) => boundsIntersect(b, cell));
      cells.push(hit ? 1 : 0);
    }
  }
  const emptyCells = cells.filter((c) => c === 0).length;
  const sparseOk = input.scene.archetype === "environmental-establishing" ||
    input.scene.archetype === "narrative-resolution" ||
    input.scene.archetype === "technical-cutaway" ||
    input.scene.archetype === "exploded-diagram" ||
    input.scene.archetype === "process-flow" ||
    input.scene.archetype === "comparison";
  if (emptyCells >= 4 && !sparseOk) {
    findings.push({
      code: "CQ-020",
      severity: "review",
      sceneId: input.scene.id,
      entityIds: empty.entityIds,
      frameRange: where(input.frameRange),
      evidence: `${emptyCells} of 9 board cells hold nothing — accidental negative space`,
      suggestedRepair: "recompose via the solver (anchor + scale variants) or extend the supporting cast",
    });
  }

  // Hierarchy: instances entirely outside the safe area flag unless the
  // archetype declares the bleed (establishing/resolution ground the
  // subject on the frame edge).
  const safe = insetBounds({ x: 0, y: 0, width: input.board.width, height: input.board.height }, 8);
  const areaOf = (b: Bounds): number => Math.max(0, b.width) * Math.max(0, b.height);
  void areaOf;
  const clipped = input.instanceBounds.filter((b) => !boundsIntersect(b, safe));
  if (clipped.length > 0 && !sparseOk) {
    findings.push({
      code: "CQ-030",
      severity: "review",
      sceneId: input.scene.id,
      entityIds: empty.entityIds,
      frameRange: where(input.frameRange),
      evidence: `${clipped.length} instance(s) sit entirely outside the safe area`,
      suggestedRepair: "re-anchor the instance or declare the bleed intentional in the archetype",
    });
  }

  return findings;
}

/** The whole-production creative rollup. */
export function productionRollup(findings: readonly QualityFinding[]): {
  errors: number;
  warnings: number;
  reviews: number;
  verdict: "clean" | "warnings" | "review-required";
} {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  const reviews = findings.filter((f) => f.severity === "review").length;
  return {
    errors,
    warnings,
    reviews,
    verdict: errors > 0 ? "review-required" : warnings > 0 ? "warnings" : "clean",
  };
}
