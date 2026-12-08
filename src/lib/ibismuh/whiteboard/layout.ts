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
    }
  | {
      /** C-contract — a dead span INSIDE the scene clock: the board shows
       *  nothing new for ≥ EMPTY_SPAN_MS (the pacing smell the milestone
       *  plan's §C asks the diagnostics to name). The TRAILING hold is
       *  deliberately never flagged — it is the authored/derived readability
       *  hold (an explicit A-contract stage), not dead air. */
      kind: "empty-span";
      severity: "warning";
      startMs: number;
      endMs: number;
      detail: string;
    }
  | {
      /** C-contract — the board is too full: the placements' union coverage
       *  of the canvas (grid-sampled, deterministic) and/or the placement
       *  count crosses the density bounds. */
      kind: "excessive-density";
      severity: "critical" | "warning";
      coverage: number;
      placements: number;
      detail: string;
    }
  | {
      /** C-contract — two placements MOVE at the same time without sharing
       *  a group: unrelated simultaneous motion (the viewer cannot follow
       *  two unrelated arguments at once). Same-group pairs are choreography,
       *  never flagged. */
      kind: "unrelated-simultaneous-motion";
      severity: "warning";
      keyA: string;
      keyB: string;
      overlapMs: number;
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
  /** C-contract — the scene's animation events (draw/write/move), for the
   *  empty-span and unrelated-motion lenses. ABSENT = those lenses stay
   *  silent (the additive-absent law — legacy callers byte-identical). */
  animations?: ReadonlyArray<{
    type: string;
    assetId: string;
    placementId?: string;
    startMs: number;
    durationMs: number;
  }>;
  /** C-contract — the scene clock for the empty-span lens. ABSENT = the
   *  lens stays silent. */
  durationMs?: number;
}

// C-contract lens constants — bounded, deterministic, documented.
/** The smallest dead span worth naming (2s of still board mid-scene). */
export const EMPTY_SPAN_MS = 2000;
/** At most this many empty-span warnings per scene (deterministic cap). */
const EMPTY_SPAN_MAX = 8;
/** The union-coverage bounds (grid-sampled at 48×27 cells). */
export const DENSITY_COVERAGE_WARN = 0.55;
export const DENSITY_COVERAGE_CRIT = 0.7;
/** The placement-count bounds. */
export const DENSITY_COUNT_WARN = 24;
export const DENSITY_COUNT_CRIT = 40;
/** Two movers overlapping less than this ride as one beat (pen lifts). */
export const MOTION_OVERLAP_MIN_MS = 120;
const MOTION_WARN_MAX = 6;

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
 *  (scale, then camera, then group-collisions by group-pair, then the
 *  C-contract lenses: empty spans in time order, density, unrelated motion
 *  pairs — each deterministic). Pure; the input is never mutated. */
export function auditSceneLayout(
  scene: {
    placements: ReadonlyArray<{ assetId: string; placementId?: string; placement: { x: number; y: number; scale: number } }>;
    semanticGroups?: Readonly<Record<string, { members?: readonly string[] }>>;
    animations?: ReadonlyArray<{
      type: string;
      assetId: string;
      placementId?: string;
      startMs: number;
      durationMs: number;
    }>;
    durationMs?: number;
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

  // 4. C-contract — the EMPTY-SPAN lens: dead spans INSIDE the scene clock
  //    (internal gaps and a long leading silence; the trailing readability
  //    hold is an explicit stage and never flagged). Absent clock/events =
  //    the lens stays silent (the additive-absent law).
  // The C-contract lenses read the SCENE's own clock/events first (every
  // caller passes the full scene object); the opts fields remain as the
  // explicit override seam for callers that carry them separately.
  const lensAnimations = scene.animations ?? opts.animations;
  const lensClock = scene.durationMs ?? opts.durationMs;
  if (lensClock !== undefined && lensAnimations) {
    const clock = lensClock;
    if (Number.isFinite(clock) && clock > 0) {
      const activity = lensAnimations
        .filter((e) => e.type === "draw_path" || e.type === "write_text" || e.type === "move_object")
        .map((e) => ({ s: Math.max(0, e.startMs), e2: Math.min(clock, e.startMs + e.durationMs) }))
        .filter((iv) => iv.e2 > iv.s)
        .sort((a, b) => a.s - b.s || a.e2 - b.e2);
      const merged: { s: number; e2: number }[] = [];
      for (const iv of activity) {
        const last = merged[merged.length - 1];
        if (last && iv.s <= last.e2) last.e2 = Math.max(last.e2, iv.e2);
        else merged.push({ ...iv });
      }
      const gaps: { s: number; e2: number }[] = [];
      if (merged.length === 0) {
        gaps.push({ s: 0, e2: clock });
      } else {
        if (merged[0].s >= EMPTY_SPAN_MS) gaps.push({ s: 0, e2: merged[0].s });
        for (let i = 1; i < merged.length && gaps.length < EMPTY_SPAN_MAX; i++) {
          const g = merged[i].s - merged[i - 1].e2;
          if (g >= EMPTY_SPAN_MS) gaps.push({ s: merged[i - 1].e2, e2: merged[i].s });
        }
      }
      for (const g of gaps.slice(0, EMPTY_SPAN_MAX)) {
        warnings.push({
          kind: "empty-span",
          severity: "warning",
          startMs: Math.round(g.s),
          endMs: Math.round(g.e2),
          detail: `the board shows nothing new for ${((g.e2 - g.s) / 1000).toFixed(1)}s (${Math.round(g.s)}–${Math.round(g.e2)}ms) — tighten the pacing, add the narration's next subject earlier, or shorten the clock`,
        });
      }
    }
  }

  // 5. C-contract — the DENSITY lens: the placements' union coverage of the
  //    canvas (grid-sampled — deterministic, bounded) and the placement
  //    count. The REMEDY rides the detail (the plan's §C asks for it).
  {
    const count = scene.placements.length;
    const cols = 48;
    const rows = 27;
    let hits = 0;
    for (let ry = 0; ry < rows; ry++) {
      const py = ((ry + 0.5) / rows) * opts.canvas.height;
      for (let rx = 0; rx < cols; rx++) {
        const px = ((rx + 0.5) / cols) * opts.canvas.width;
        for (const r of rects.values()) {
          if (px >= r.x0 && px <= r.x1 && py >= r.y0 && py <= r.y1) {
            hits++;
            break;
          }
        }
      }
    }
    const coverage = hits / (cols * rows);
    const countCrit = count >= DENSITY_COUNT_CRIT;
    const countWarn = count >= DENSITY_COUNT_WARN;
    const coverCrit = coverage >= DENSITY_COVERAGE_CRIT;
    const coverWarn = coverage >= DENSITY_COVERAGE_WARN;
    if (countCrit || countWarn || coverCrit || coverWarn) {
      const severity: "critical" | "warning" = countCrit || coverCrit ? "critical" : "warning";
      warnings.push({
        kind: "excessive-density",
        severity,
        coverage: Math.round(coverage * 1000) / 1000,
        placements: count,
        detail: `the board covers ${(coverage * 100).toFixed(0)}% of the canvas with ${count} placements — spread the board, drop or shrink a cluster, or split the scene`,
      });
    }
  }

  // 6. C-contract — the UNRELATED SIMULTANEOUS MOTION lens: two move_object
  //    events overlapping in time whose placements share NO group. Same-group
  //    pairs are choreography (one argument moving together); unrelated pairs
  //    fight for the viewer's attention. Absent events = silent.
  if (lensAnimations) {
    const movers = lensAnimations
      .filter((e) => e.type === "move_object")
      .map((e) => ({ key: e.placementId ?? e.assetId, s: e.startMs, e2: e.startMs + e.durationMs }))
      .sort((a, b) => a.s - b.s || a.key.localeCompare(b.key));
    const groupOf = new Map<string, Set<string>>();
    if (opts.groupMembers) {
      for (const [gid, members] of opts.groupMembers) {
        for (const m of members) {
          if (!groupOf.has(m)) groupOf.set(m, new Set());
          groupOf.get(m)?.add(gid);
        }
      }
    }
    let pushed = 0;
    for (let i = 0; i < movers.length && pushed < MOTION_WARN_MAX; i++) {
      for (let j = i + 1; j < movers.length && pushed < MOTION_WARN_MAX; j++) {
        const a = movers[i];
        const b = movers[j];
        if (b.s >= a.e2) break; // sorted by start — no later pair overlaps a
        const overlap = Math.min(a.e2, b.e2) - Math.max(a.s, b.s);
        if (overlap < MOTION_OVERLAP_MIN_MS) continue;
        const ga = groupOf.get(a.key);
        const gb = groupOf.get(b.key);
        const shared = ga && gb ? [...ga].some((g) => gb.has(g)) : false;
        if (shared) continue;
        warnings.push({
          kind: "unrelated-simultaneous-motion",
          severity: "warning",
          keyA: a.key,
          keyB: b.key,
          overlapMs: Math.round(overlap),
          detail: `"${a.key}" and "${b.key}" move at the same time for ${Math.round(overlap)}ms without a shared group — sequence the moves or group them into one choreography`,
        });
        pushed++;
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
