// ---------------------------------------------------------------------------
// WB-02B — AGENT A INTEGRATION ADAPTER (spec §18).
//
// The integration contract: expose drawing guides with
//   - STABLE PATH IDENTITY   (deterministic `sg-<n>` ids, pinned by the
//                             double-run battery pin),
//   - ORDERED GEOMETRY       (pen-ordered points, optional quad controls),
//   - OBJECT IDENTITY        (comp-<id> per source skeleton component),
//   - SOURCE COORDINATE SYSTEM (raster px, w×h carried per guide),
//   - PROTECTED ANCHORS      (the §11 anchors, carried with the geometry),
//   - COVERAGE EVIDENCE      (per-arm coverage vs the annotated arms),
//   - SOURCE-MASK PROVENANCE (the input mask's SHA-256 + component size).
//
// Agent A's renderer and mask representation are NOT touched — this module
// only adapts guides INTO the existing WhiteboardAsset upload convention
// (the same bare-path-fragment convention the WB-02A render lane used), so
// the future registered-ink renderer consumes guides without any
// renderer-side change.
//
// Node-side helper (NOT imported by the pure modules): attach the real
// SHA-256 provenance to guides.
// ---------------------------------------------------------------------------

import type { DrawingGuide } from "./extract";

export interface GuideAssetFragment {
  /** Bare path fragment (the P2B upload convention): one single-subpath
   *  `<path id d>` per guide, house ink, rounded caps. */
  svg: string;
  pathIds: string[];
  commands: number;
}

/** Compose the bare SVG path fragment for a guide set (deterministic;
 *  draw order = guide order). The ids satisfy the WB_ID_RE namespace law
 *  (no `--`/`::`), so the renderer's `${assetId}--${pathId}` seam stays
 *  unambiguous. */
export function guidesToAssetFragment(guides: DrawingGuide[]): GuideAssetFragment {
  const parts: string[] = [];
  const pathIds: string[] = [];
  let commands = 0;
  for (const g of guides) {
    if (g.points.length < 2) {
      // Isolated single-pixel features stay representable as zero-length
      // subpaths — punctuation/dots must survive (spec §7: never delete).
      if (g.points.length === 1) {
        const p = g.points[0];
        parts.push(`<path id="${g.pathId}" d="M ${p.x} ${p.y} L ${p.x} ${p.y}" fill="none" stroke="#1d3557" stroke-width="1" stroke-linecap="round"/>`);
        pathIds.push(g.pathId);
        commands += 1;
      }
      continue;
    }
    const seg = [`M ${g.points[0].x} ${g.points[0].y}`];
    for (let i = 1; i < g.points.length; i++) {
      const c = g.quad?.[i - 1];
      seg.push(c ? `Q ${c.x} ${c.y} ${g.points[i].x} ${g.points[i].y}` : `L ${g.points[i].x} ${g.points[i].y}`);
      commands++;
    }
    parts.push(`<path id="${g.pathId}" d="${seg.join(" ")}" fill="none" stroke="#1d3557" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>`);
    pathIds.push(g.pathId);
  }
  return { svg: parts.join("\n"), pathIds, commands };
}

/** Coverage evidence rollup per guide: which annotated arms the guide's
 *  geometry supports (nearest-segment CHEBYSHEV coverage ≥ the §14 floor —
 *  the frozen corpus tolerance law). */
export function attachCoverageEvidence(
  guides: DrawingGuide[],
  arms: Array<{ id: string; samples: Array<{ x: number; y: number }>; anchor?: { x: number; y: number } }>,
  floor = 0.95,
  tolerance = 2
): void {
  for (const g of guides) {
    const contributions: { armId: string; coverage: number }[] = [];
    for (const arm of arms) {
      let hit = 0;
      for (const s of arm.samples) {
        let best = Infinity;
        for (let i = 0; i + 1 < g.points.length; i++) {
          const a = g.points[i];
          const b = g.points[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const fx0 = s.x - a.x;
          const fy0 = s.y - a.y;
          const evalT = (t: number): number => Math.max(Math.abs(s.x - (a.x + t * dx)), Math.abs(s.y - (a.y + t * dy)));
          const cands = [0, 1];
          if (dx !== 0) cands.push(fx0 / dx);
          if (dy !== 0) cands.push(fy0 / dy);
          if (dx - dy !== 0) cands.push((fx0 - fy0) / (dx - dy));
          if (dx + dy !== 0) cands.push((fx0 + fy0) / (dx + dy));
          for (const t0 of cands) {
            const t = Math.max(0, Math.min(1, t0));
            best = Math.min(best, evalT(t));
          }
        }
        if (best <= tolerance + 1e-9) hit++;
      }
      const coverage = arm.samples.length ? hit / arm.samples.length : 0;
      if (coverage >= floor) contributions.push({ armId: arm.id, coverage: Math.round(coverage * 10000) / 10000 });
    }
    g.coverageEvidence = contributions.length ? contributions : undefined;
  }
}
