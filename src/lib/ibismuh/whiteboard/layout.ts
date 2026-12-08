// layout.ts — the LAYOUT DIAGNOSTIC CORE (the productization milestone's
// Workstream C3/C4): the deterministic, leaf-pure geometry the audit and
// the recipe-repair path read. NOT a second renderer, NOT a timing engine,
// NOT a camera system — a read-only geometry lens over the doc's own
// shapes, plus a bounded repair applier for GENERATED recipe layouts.
//
// THE LAWS:
//   · PURE + deterministic — no random search, no wall-clock, no DOM
//     measurement, no module state. Same inputs → same warnings, same
//     repairs, in the same order (stable sort, explicit tie-breaking).
//   · HONEST — the audit RETURNS WARNINGS, it never silently moves
//     authored elements. Auto-repair is a SEPARATE, explicit op that only
//     ever touches the keys the caller authorizes (the recipe receipt's
//     addedKeys — a recipe's own output; an explicit user edit's key is
//     never authorized, by construction).
//   · LEAF-PURE — geometry comes IN (the viewBox seam); this module
//     imports no library, no planner, no timing. The caller hands the
//     same viewBox map the merged library carries.
//   · COORDINATE SPACE — scene units, the doc's own placement space (the
//     same x/y the validator and the camera speak; +x right, +y down).
//
// Pinned by scripts/test-whiteboard-layout.mts.

/** One occupied rectangle: a placement's painted box in scene units
 *  (center = the placement's x/y; size = the asset's viewBox × scale). */
export interface OccupiedRect {
  /** The placement identity key. */
  key: string;
  /** Left edge (x - w/2). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The structured warning kinds (the milestone's §C4 contract — the Studio
 *  displays them, the benchmark receipts record them). */
export type LayoutWarning =
  | {
      kind: "label-collision";
      severity: "critical" | "warning";
      groupId: string;
      withGroupId: string;
      /** The overlap as a fraction of the smaller group's area. */
      overlap: number;
      detail: string;
    }
  | {
      kind: "arrow-blocked";
      severity: "critical" | "warning";
      arrowId: string;
      obstacleId: string;
      detail: string;
    }
  | {
      kind: "below-readable-scale";
      severity: "critical" | "warning";
      assetId: string;
      key: string;
      requiredScale: number;
      actualScale: number;
      detail: string;
    }
  | {
      kind: "outside-safe-camera";
      severity: "critical" | "warning";
      groupId: string;
      key: string;
      aspect: string;
      /** How far past the safe band, in scene units. */
      overflow: number;
      detail: string;
    };

export interface LayoutAuditOptions {
  /** The asset viewBox map (the geometry seam — loadLibrary's index). */
  viewBoxByAsset: ReadonlyMap<string, { w: number; h: number }>;
  /** The project canvas (scene units). */
  canvas: { width: number; height: number };
  /** The aspect id the receipt records (free text — "16:9" etc.). */
  aspect: string;
  /** The safe camera band, as a fraction of the canvas kept clear of the
   *  edges (default 0.06 — the camera drift's breathing room). */
  safeBandFraction?: number;
  /** The readable-scale floor (default 0.45 — below this a stroke asset's
   *  lines blur at 1080p delivery). */
  minReadableScale?: number;
  /** The group-membership map (groupId → member keys) for the group-level
   *  warnings; absent group checks ride placements only. */
  groupMembers?: ReadonlyMap<string, readonly string[]>;
  /** Rects the audit must NOT flag — the arrowhead/attach parts that
   *  legitimately sit inside another group's box (the attach law's marks).
   *  Absent = nothing exempt. */
  exemptKeys?: ReadonlySet<string>;
}

/** The overlap fraction of the smaller rect's area (0 = disjoint, 1 = one
 *  inside the other). Deterministic. */
export function overlapFraction(a: OccupiedRect, b: OccupiedRect): number {
  const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  if (ox <= 0 || oy <= 0) return 0;
  const areaA = (a.x1 - a.x0) * (a.y1 - a.y0);
  const areaB = (b.x1 - b.x0) * (b.y1 - b.y0);
  const smaller = Math.max(Math.min(areaA, areaB), Number.EPSILON);
  return (ox * oy) / smaller;
}

/** The placement's occupied rect — the viewBox × scale box that OPENS at
 *  the placement's x/y (the compose law: translate(x y) over [0, viewBox]
 *  content). Unknown viewBox = a point rect (honest minimum). */
export function rectForPlacement(
  viewBoxByAsset: ReadonlyMap<string, { w: number; h: number }>,
  placement: { assetId: string; placementId?: string; placement: { x: number; y: number; scale: number } }
): OccupiedRect {
  const vb = viewBoxByAsset.get(placement.assetId) ?? { w: 1, h: 1 };
  // THE COMPOSE LAW (the 2026-12-07 external review's P1-4 root cause): a
  // placement's x/y is where the asset's local (0,0) LANDS — the renderer's
  // compose emits `translate(x y) rotate scale` over content that spans
  // [0, viewBox] (the SVG viewBox's own definition), so the occupied box
  // OPENS at the placement and extends by viewBox×scale. The camera
  // director's assetBBox and the semantic layer's computeGroupBounds read
  // the same convention ("the box opens at the placement itself"). This
  // lens modeled x/y as the box CENTER — a half-box shift in both axes —
  // and the S-PAK-5 benchmark's title card (scale 1.25, half-width 500)
  // finally crossed the band edge with it: the recorded "title-card
  // safe-band overflow" was a PHANTOM — the render composes the card
  // 155 units INSIDE the band. The milestone report's defect 2 names this
  // repair as its true root cause (the scaffold's sizing was never wrong).
  const w = vb.w * placement.placement.scale;
  const h = vb.h * placement.placement.scale;
  return {
    key: placement.placementId ?? placement.assetId,
    x0: placement.placement.x,
    y0: placement.placement.y,
    x1: placement.placement.x + w,
    y1: placement.placement.y + h,
  };
}

/** The group's union rect (its members' boxes; unknown members ignored —
 *  an empty group reads as a point at the origin, never a crash). */
export function rectForGroup(rects: ReadonlyMap<string, OccupiedRect>, memberKeys: readonly string[]): OccupiedRect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let found = false;
  for (const key of memberKeys) {
    const r = rects.get(key);
    if (!r) continue;
    found = true;
    x0 = Math.min(x0, r.x0);
    y0 = Math.min(y0, r.y0);
    x1 = Math.max(x1, r.x1);
    y1 = Math.max(y1, r.y1);
  }
  return found ? { key: memberKeys.join("+"), x0, y0, x1, y1 } : null;
}

const CRITICAL_OVERLAP = 0.35;
const CRITICAL_OVERFLOW = 40;

/** The audit: the scene's structured layout warnings, in a STABLE order
 *  (group-collisions by group-pair, then scale, then camera — each by key).
 *  Pure; the input is never mutated. */
export function auditSceneLayout(
  scene: {
    placements: ReadonlyArray<{ assetId: string; placementId?: string; placement: { x: number; y: number; scale: number } }>;
    semanticGroups?: Readonly<Record<string, { members?: readonly string[] }>>;
  },
  opts: LayoutAuditOptions
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];
  const exempt = opts.exemptKeys ?? new Set<string>();
  const rects = new Map<string, OccupiedRect>();
  for (const pl of scene.placements) {
    const r = rectForPlacement(opts.viewBoxByAsset, pl);
    if (!exempt.has(r.key)) rects.set(r.key, r);
  }

  // 1. The readable-scale lens: a placement below the floor warns (critical
  //    when it is far below — half the floor — since the stroke ink cannot
  //    carry a delivery at that size).
  const floor = opts.minReadableScale ?? 0.45;
  for (const pl of scene.placements) {
    const key = pl.placementId ?? pl.assetId;
    if (exempt.has(key)) continue;
    if (pl.placement.scale < floor) {
      warnings.push({
        kind: "below-readable-scale",
        severity: pl.placement.scale < floor / 2 ? "critical" : "warning",
        assetId: pl.assetId,
        key,
        requiredScale: floor,
        actualScale: pl.placement.scale,
        detail: `"${key}" draws at scale ${pl.placement.scale} — below the ${floor} readable floor at delivery size`,
      });
    }
  }

  // 2. The camera-safe lens: per PLACEMENT first (the honest unit the editor
  //    selects), then per GROUP (the union box the camera frames).
  const band = opts.safeBandFraction ?? 0.06;
  const safeX0 = opts.canvas.width * band;
  const safeX1 = opts.canvas.width * (1 - band);
  const safeY0 = opts.canvas.height * band;
  const safeY1 = opts.canvas.height * (1 - band);
  const overflowOf = (r: OccupiedRect): number =>
    Math.max(safeX0 - r.x0, r.x1 - safeX1, safeY0 - r.y0, r.y1 - safeY1, 0);
  for (const [key, r] of rects) {
    const overflow = overflowOf(r);
    if (overflow > 0) {
      warnings.push({
        kind: "outside-safe-camera",
        severity: overflow > CRITICAL_OVERFLOW ? "critical" : "warning",
        groupId: key,
        key,
        aspect: opts.aspect,
        overflow: Math.round(overflow),
        detail: `"${key}" runs ${Math.round(overflow)} scene units past the ${opts.aspect} safe band`,
      });
    }
  }
  if (opts.groupMembers) {
    for (const [groupId, members] of [...opts.groupMembers].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const g = rectForGroup(rects, members);
      if (!g) continue;
      const overflow = overflowOf(g);
      if (overflow > 0) {
        warnings.push({
          kind: "outside-safe-camera",
          severity: overflow > CRITICAL_OVERFLOW ? "critical" : "warning",
          groupId,
          key: groupId,
          aspect: opts.aspect,
          overflow: Math.round(overflow),
          detail: `group "${groupId}" runs ${Math.round(overflow)} scene units past the ${opts.aspect} safe band`,
        });
      }
    }
  }

  // 3. The collision lens: GROUP pairs first (the director's units — two
  //    semantic clusters fighting for the same ink). Placement-pair checks
  //    would flag every compound's own parts (the parts LEGITIMATELY touch);
  //    the group lens is the honest one. Same-group members never collide.
  if (opts.groupMembers) {
    const entries = [...opts.groupMembers].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const [ga, membersA] = entries[i];
        const [gb, membersB] = entries[j];
        const ra = rectForGroup(rects, membersA);
        const rb = rectForGroup(rects, membersB);
        if (!ra || !rb) continue;
        const overlap = overlapFraction(ra, rb);
        if (overlap > 0) {
          warnings.push({
            kind: "label-collision",
            severity: overlap > CRITICAL_OVERLAP ? "critical" : "warning",
            groupId: ga,
            withGroupId: gb,
            overlap: Math.round(overlap * 1000) / 1000,
            detail: `groups "${ga}" and "${gb}" overlap ${(overlap * 100).toFixed(0)}% of the smaller one's box`,
          });
        }
      }
    }
  }

  return warnings;
}

// ---------------------------------------------------------------------------
// The bounded repair — generated recipe layouts only
// ---------------------------------------------------------------------------

export interface LayoutRepairResult {
  scene: {
    placements: Array<{ assetId: string; placementId?: string; placement: { x: number; y: number; scale: number; rotateDeg?: number }; [k: string]: unknown }>;
    [k: string]: unknown;
  };
  /** The keys the repair moved, in the order they were moved. */
  movedKeys: string[];
  /** The warnings the repair could NOT clear (honest remainder). */
  remaining: LayoutWarning[];
}

const MAX_REPAIR_STEPS = 24;
const REPAIR_STEP = 24;

/** The bounded repair for GENERATED recipe layouts: nudge the authorized
 *  keys (a recipe's own addedKeys — never an explicit user edit's) until
 *  the critical camera/collision warnings clear, or the step budget
 *  spends. Deterministic: the move direction is the vector toward the
 *  canvas center, the step count is fixed, the order is the caller's key
 *  order. Scale warnings are REPORTED, never auto-repaired (a scale is an
 *  authored decision about readability, not a geometry accident). */
export function repairRecipeLayout(
  scene: {
    placements: Array<{ assetId: string; placementId?: string; placement: { x: number; y: number; scale: number; rotateDeg?: number }; [k: string]: unknown }>;
    [k: string]: unknown;
  },
  repairableKeys: readonly string[],
  opts: LayoutAuditOptions
): LayoutRepairResult | null {
  const authorized = new Set(repairableKeys);
  if (authorized.size === 0) return null;
  const working = {
    ...scene,
    placements: scene.placements.map((p) => ({ ...p, placement: { ...p.placement } })),
  };
  const keyOf = (p: { assetId: string; placementId?: string }): string => p.placementId ?? p.assetId;
  const movedKeys: string[] = [];
  let remaining: LayoutWarning[] = [];

  for (let step = 0; step < MAX_REPAIR_STEPS; step++) {
    const audit = auditSceneLayout(working, opts);
    remaining = audit;
    const criticals = audit.filter(
      (w) =>
        w.severity === "critical" &&
        (w.kind === "outside-safe-camera" || w.kind === "label-collision")
    );
    if (criticals.length === 0) break;

    // The move plan: for each authorized key involved in a critical, the
    // deterministic nudge toward the canvas center. One pass per step.
    let movedAny = false;
    for (const p of working.placements) {
      const key = keyOf(p);
      if (!authorized.has(key)) continue;
      const involved = criticals.some((w) =>
        w.kind === "outside-safe-camera" ? w.key === key : w.kind === "label-collision" ? groupHasKey(opts.groupMembers, w.groupId, key) || groupHasKey(opts.groupMembers, w.withGroupId, key) : false
      );
      if (!involved) continue;
      const cx = opts.canvas.width / 2;
      const cy = opts.canvas.height / 2;
      const dx = cx - p.placement.x;
      const dy = cy - p.placement.y;
      const len = Math.max(Math.hypot(dx, dy), Number.EPSILON);
      const stepX = Math.round((dx / len) * Math.min(REPAIR_STEP, Math.abs(dx)));
      const stepY = Math.round((dy / len) * Math.min(REPAIR_STEP, Math.abs(dy)));
      if (stepX !== 0 || stepY !== 0) {
        p.placement = { ...p.placement, x: p.placement.x + stepX, y: p.placement.y + stepY };
        if (!movedKeys.includes(key)) movedKeys.push(key);
        movedAny = true;
      }
    }
    if (!movedAny) break; // nothing authorized was involved — honest stop
  }

  if (movedKeys.length === 0) return null;
  return { scene: working, movedKeys, remaining };
}

function groupHasKey(
  members: ReadonlyMap<string, readonly string[]> | undefined,
  groupId: string,
  key: string
): boolean {
  return members?.get(groupId)?.includes(key) ?? false;
}
