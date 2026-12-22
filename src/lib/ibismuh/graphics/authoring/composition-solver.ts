// GFX-SPRINT-05 — the deterministic composition solver (Phase 6).
//
// Candidate-based constrained placement over the composition archetypes:
// environmental-establishing · object-close-up · technical-cutaway ·
// exploded-diagram · process-flow · comparison · narrative-resolution.
// Each archetype carries NORMALIZED candidate regions for the primary
// subject, supporting objects and annotations; the solver generates
// candidate layouts (subject scale variants × anchor positions ×
// alignment alternatives), REJECTS candidates violating the hard
// constraints, and RANKS valid candidates with the normalized objective:
//
//   cost = 0.30·focalPlacement + 0.20·hierarchy + 0.20·labelReadability
//        + 0.15·alignment + 0.10·balance + 0.05·continuity
//
// every penalty in [0, 1]; deterministic tie-breaking by candidate id;
// bounded enumeration with a beam width of 16 and a candidate budget; a
// typed failure (with the conflicting constraints) when nothing valid
// remains — never a silent broken layout.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { CompositionArchetype, SceneInstance, SceneSpec, SemanticEntity, SemanticProductionPlan } from "./contracts";
import { boundsCenter, boundsIntersect, boundsUnion, insetBounds, type Bounds, type Vec2 } from "./geometry";

export const BEAM_WIDTH = 16;
export const CANDIDATE_BUDGET = 256;

export const COST_WEIGHTS = {
  focalPlacement: 0.3,
  hierarchy: 0.2,
  labelReadability: 0.2,
  alignment: 0.15,
  balance: 0.1,
  continuity: 0.05,
} as const;

export interface ArchetypeRegion {
  /** Normalized primary-subject regions [x, y, w, h] (0..1 of the board). */
  primary: Bounds[];
  /** Normalized support regions. */
  support: Bounds[];
  /** The focal point the primary subject should land near. */
  focal: Vec2;
  /** Subjects may intentionally bleed past the safe area (establishing
   *  shots ground the subject on the frame edge). */
  subjectBleed: boolean;
}

const B = (x: number, y: number, w: number, h: number): Bounds => ({ x, y, width: w, height: h });

/** The archetype region templates (normalized). */
export const ARCHETYPE_REGIONS: Record<CompositionArchetype, ArchetypeRegion> = {
  "environmental-establishing": {
    primary: [B(0.42, 0.38, 0.5, 0.55), B(0.5, 0.42, 0.42, 0.5)],
    support: [B(0.04, 0.5, 0.3, 0.44), B(0.06, 0.18, 0.22, 0.24)],
    focal: [0.62, 0.62],
    subjectBleed: true,
  },
  "object-close-up": {
    primary: [B(0.24, 0.24, 0.52, 0.52), B(0.3, 0.2, 0.44, 0.56)],
    support: [B(0.66, 0.56, 0.28, 0.3)],
    focal: [0.5, 0.48],
    subjectBleed: false,
  },
  "technical-cutaway": {
    primary: [B(0.18, 0.2, 0.64, 0.6), B(0.22, 0.26, 0.56, 0.52)],
    support: [B(0.74, 0.24, 0.2, 0.5), B(0.06, 0.3, 0.14, 0.4)],
    focal: [0.46, 0.48],
    subjectBleed: false,
  },
  "exploded-diagram": {
    primary: [B(0.3, 0.18, 0.4, 0.5)],
    support: [B(0.04, 0.3, 0.2, 0.4), B(0.76, 0.3, 0.2, 0.4), B(0.36, 0.66, 0.28, 0.26)],
    focal: [0.5, 0.4],
    subjectBleed: false,
  },
  "process-flow": {
    primary: [B(0.56, 0.36, 0.36, 0.36)],
    support: [B(0.06, 0.36, 0.2, 0.32), B(0.3, 0.36, 0.2, 0.32)],
    focal: [0.7, 0.52],
    subjectBleed: false,
  },
  comparison: {
    primary: [B(0.08, 0.24, 0.38, 0.5)],
    support: [B(0.54, 0.24, 0.38, 0.5)],
    focal: [0.27, 0.5],
    subjectBleed: false,
  },
  "narrative-resolution": {
    primary: [B(0.44, 0.36, 0.5, 0.56), B(0.36, 0.4, 0.56, 0.52)],
    support: [B(0.05, 0.5, 0.26, 0.4)],
    focal: [0.62, 0.6],
    subjectBleed: true,
  },
};

export interface SolverIssue {
  code: string;
  message: string;
}

export interface LayoutDecision {
  id: string;
  /** instanceId → the placement the solver settles on. */
  placements: Map<string, { position: Vec2; scale: [number, number] }>;
  /** The subject's screen bounds under the decision. */
  subjectBounds: Bounds;
  penalties: {
    focalPlacement: number;
    hierarchy: number;
    labelReadability: number;
    alignment: number;
    balance: number;
    continuity: number;
  };
  cost: number;
}

export type CompositionFailure = {
  ok: false;
  code: string;
  message: string;
  conflictingConstraints: string[];
};

export type CompositionSuccess = { ok: true; decision: LayoutDecision; candidatesEvaluated: number };

export interface SolveContext {
  plan: SemanticProductionPlan;
  scene: SceneSpec;
  /** entity id → semantic entity. */
  entityOf: (id: string) => SemanticEntity | undefined;
  /** instanceId → the world bounds its asset occupies at scale 1 (local). */
  localBounds: Map<string, Bounds>;
  /** instanceId → the previous scene's matched world bounds (continuity). */
  continuityBounds?: Map<string, Bounds>;
  board: { width: number; height: number };
  safeMarginPx: number;
  /** The label readability penalty the typography pass reports (0..1). */
  labelReadabilityPenalty?: number;
}

/** The normalized clamp. */
const unit = (v: number): number => Math.max(0, Math.min(1, v));

/** Solve one scene's composition. */
export function solveComposition(ctx: SolveContext): CompositionSuccess | CompositionFailure {
  const conflicting: string[] = [];
  const region = ARCHETYPE_REGIONS[ctx.scene.archetype];
  const board = ctx.board;

  // The subjects: instances whose semantic entity is a subject. A scene
  // MAY legitimately declare none (a process flow driven by energy paths,
  // a diagram cast) — the authored positions stand and the creative pass
  // notes it; that is not a solver failure.
  const subjects = ctx.scene.instances.filter((i) => ctx.entityOf(i.semanticId)?.role === "subject");
  if (subjects.length === 0) {
    return {
      ok: true,
      decision: {
        id: "authored-cast",
        placements: new Map(),
        subjectBounds: { x: 0, y: 0, width: 0, height: 0 },
        penalties: { focalPlacement: 0, hierarchy: 0, labelReadability: unit(ctx.labelReadabilityPenalty ?? 0), alignment: 0, balance: 0, continuity: 0 },
        cost: unit(ctx.labelReadabilityPenalty ?? 0) * COST_WEIGHTS.labelReadability,
      },
      candidatesEvaluated: 0,
    };
  }

  // Candidate generation: subject scale variants (RELATIVE to each
  // subject's authored scale — the solver never flattens a 1.44x cast) ×
  // anchor positions (the archetype's normalized regions + each subject's
  // AUTHORED anchor — the authored composition competes and can win).
  const scaleVariants = [0.85, 1, 1.18, 1.35];
  const anchors: Vec2[] = [];
  for (const r of region.primary) {
    anchors.push(
      [r.x * board.width, r.y * board.height],
      [(r.x + r.width) * board.width, r.y * board.height],
      [r.x * board.width, (r.y + r.height) * board.height],
      [(r.x + r.width) * board.width, (r.y + r.height) * board.height],
      [(r.x + r.width / 2) * board.width, (r.y + r.height / 2) * board.height],
    );
  }
  const authoredAnchors = new Map<string, Vec2>(subjects.map((s2) => [s2.id, [s2.position[0], s2.position[1]] as Vec2]));

  interface Candidate {
    id: string;
    placements: Map<string, { position: Vec2; scale: [number, number] }>;
    subjectBounds: Bounds;
    penalties: LayoutDecision["penalties"];
    cost: number;
  }

  const safe = insetBounds({ x: 0, y: 0, width: board.width, height: board.height }, ctx.safeMarginPx);
  const candidates: Candidate[] = [];
  let evaluated = 0;

  const focalFrac = region.focal;
  const focalPt: Vec2 = [focalFrac[0] * board.width, focalFrac[1] * board.height];

  outer:
  for (const [si, subject] of subjects.entries()) {
    const local = ctx.localBounds.get(subject.id);
    if (local === undefined) {
      conflicting.push(`no local bounds for subject "${subject.id}"`);
      continue;
    }
    const authoredScale = subject.scale[0];
    const subjectAnchors: Vec2[] = [...anchors, authoredAnchors.get(subject.id) ?? subject.position];
    for (const [ai, anchor] of subjectAnchors.entries()) {
      for (const [vi, sv] of scaleVariants.entries()) {
        if (candidates.length >= CANDIDATE_BUDGET) break outer;
        evaluated++;
        const effScale = sv * authoredScale;
        const w = local.width * effScale;
        const h = local.height * effScale;
        const px = anchor[0];
        const py = anchor[1];
        const subjectBounds: Bounds = { x: px, y: py - h, width: w, height: h };
        // Hard constraints:
        if (!Number.isFinite(subjectBounds.x) || !Number.isFinite(subjectBounds.y) || w <= 0 || h <= 0) {
          conflicting.push("invalid geometry (non-finite or nonpositive extents)");
          continue;
        }
        if (!region.subjectBleed) {
          const fitsSafe = subjectBounds.x >= safe.x - 8 && subjectBounds.y >= safe.y - 8 &&
            subjectBounds.x + subjectBounds.width <= safe.x + safe.width + 8 &&
            subjectBounds.y + subjectBounds.height <= safe.y + safe.height + 8;
          if (!fitsSafe) continue;
        }
        // penalties
        const center = boundsCenter(subjectBounds);
        const diag = Math.hypot(board.width, board.height);
        const focalPlacement = unit(dist2(center, focalPt) / (diag * 0.3));
        // hierarchy: the subject must draw the largest bounds of all
        // non-environment instances (importance ≥ 0.6)
        let hierarchy = 0;
        for (const other of ctx.scene.instances) {
          if (other.id === subject.id) continue;
          const role = ctx.entityOf(other.semanticId)?.role;
          if (role === "environment") continue;
          const ob = ctx.localBounds.get(other.id);
          if (ob === undefined) continue;
          const otherArea = ob.width * other.scale[0] * ob.height * other.scale[1];
          const myArea = w * h;
          if (otherArea > myArea) hierarchy = unit(hierarchy + 0.34);
        }
        const labelReadability = unit(ctx.labelReadabilityPenalty ?? 0);
        // alignment: position snapped to the spacing grid costs 0, else grows
        const grid = 8;
        const alignment = unit(((px % grid) + (py % grid)) / (grid * 2));
        // balance: the placed-subject center vs the archetype focal's pull
        const allBounds = boundsUnion([
          subjectBounds,
          ...ctx.scene.instances.filter((i) => i.id !== subject.id && ctx.localBounds.has(i.id))
            .map((i) => {
              const lb = ctx.localBounds.get(i.id);
              if (lb === undefined) return subjectBounds;
              return { x: i.position[0], y: i.position[1] - lb.height * i.scale[1], width: lb.width * i.scale[0], height: lb.height * i.scale[1] };
            }),
        ]);
        const balance = unit(dist2(boundsCenter(allBounds), [board.width / 2, board.height / 2]) / (diag * 0.2));
        // continuity: the subject's anchor distance from its previous-scene bounds
        let continuity = 0;
        const prev = ctx.continuityBounds?.get(subject.id);
        if (prev !== undefined) {
          continuity = unit(dist2(center, boundsCenter(prev)) / (diag * 0.25));
        }
        const cost =
          COST_WEIGHTS.focalPlacement * focalPlacement +
          COST_WEIGHTS.hierarchy * hierarchy +
          COST_WEIGHTS.labelReadability * labelReadability +
          COST_WEIGHTS.alignment * alignment +
          COST_WEIGHTS.balance * balance +
          COST_WEIGHTS.continuity * continuity;
        candidates.push({
          id: `cand-${subject.id}-${si}-${ai}-${vi}`,
          placements: new Map([[subject.id, { position: [px, py], scale: [effScale, effScale] }]]),
          subjectBounds,
          penalties: { focalPlacement, hierarchy, labelReadability, alignment, balance, continuity },
          cost: Math.round(cost * 10000) / 10000,
        });
      }
    }
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      code: "COMP-010",
      message: "no candidate satisfies the hard constraints",
      conflictingConstraints: conflicting.length > 0 ? conflicting : ["every candidate clipped the safe area"],
    };
  }

  // Beam: keep the top BEAM_WIDTH by cost, ties by candidate id.
  const beam = [...candidates]
    .sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, BEAM_WIDTH);
  const best = beam[0];
  if (best === undefined) {
    return { ok: false, code: "COMP-011", message: "the beam is empty", conflictingConstraints: conflicting };
  }

  // Obstruction check against supports (the undeclared-obstruction law):
  const supportBounds = ctx.scene.instances
    .filter((i) => ctx.entityOf(i.semanticId)?.role === "support" && ctx.localBounds.has(i.id))
    .map((i) => {
      const lb = ctx.localBounds.get(i.id);
      if (lb === undefined) return null;
      return { x: i.position[0], y: i.position[1] - lb.height * i.scale[1], width: lb.width * i.scale[0], height: lb.height * i.scale[1] };
    })
    .filter((b): b is Bounds => b !== null);
  const blocked = supportBounds.filter((b) => boundsIntersect(b, best.subjectBounds));
  if (blocked.length > 0 && best.penalties.focalPlacement > 0.9) {
    return {
      ok: false,
      code: "COMP-020",
      message: "the best candidate obstructs supporting information",
      conflictingConstraints: [
        ...conflicting,
        "subject overlaps a support element while also sitting far from the archetype focal point",
      ],
    };
  }

  return {
    ok: true,
    decision: {
      id: best.id,
      placements: best.placements,
      subjectBounds: best.subjectBounds,
      penalties: best.penalties,
      cost: best.cost,
    },
    candidatesEvaluated: evaluated,
  };
}

function dist2(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Instance cast summary for the QA report (which instances were placed
 *  by the solver vs authored statically). */
export function solverCastSummary(scene: SceneSpec, entities: readonly SemanticEntity[]): {
  subjects: SceneInstance[];
  supports: SceneInstance[];
  environment: SceneInstance[];
} {
  const roleOf = (semanticId: string): string => entities.find((e) => e.id === semanticId)?.role ?? "support";
  return {
    subjects: scene.instances.filter((i) => roleOf(i.semanticId) === "subject"),
    supports: scene.instances.filter((i) => roleOf(i.semanticId) === "support"),
    environment: scene.instances.filter((i) => roleOf(i.semanticId) === "environment"),
  };
}
