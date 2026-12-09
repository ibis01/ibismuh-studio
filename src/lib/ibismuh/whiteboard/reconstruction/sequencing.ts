// Unlimited-SVG reconstruction lane — STROKE GROUPING + SEQUENCING
// (master prompt §8: the drawing-sequence intelligence).
//
// THE LAWS
//   • Deterministic: same fragment ⇒ same sequence (greedy nearest-endpoint
//     with TOTAL tie-breaking: distance → document order → start-before-
//     end; no randomness, no float ties left unresolved).
//   • Inside the existing contract: the sequence lands ONLY in the
//     manifest's drawOrderCandidate/groupId/dependencies/evidence (compiled
//     into drawOrder/penGroups by compile.ts) and the per-stroke direction
//     rides the initial draw map (the ONE draw-order authority for uploads).
//     Nothing here speaks to timing.ts — the engine consumes the compiled
//     fields exactly as before.
//   • Honest: every grouped/ordered stroke carries WHY (evidence strings
//     the review panel renders).
//
// THE PLAN (§8.3/§8.4):
//   1. GROUP — progressive strokes join logical visual parts through bbox
//      proximity (a gap threshold scaled by the strokes' own sizes); a
//      union-find pass turns the proximity graph into deterministic
//      components (obj-1, obj-2, … numbered by reading order).
//   2. ORDER THE GROUPS — reading order (top-left first; ties by document
//      order). Fill shapes follow their containing group; labels follow
//      their nearest stroke's position (the §8.4 law, now group-aware).
//   3. ORDER WITHIN A GROUP — greedy nearest-endpoint chain (pen-travel
//      minimization, the whiteboard's own economy): walk from the current
//      pen point to the nearest unvisited stroke ENDPOINT, continue from
//      there. Direction is PRESERVED per stroke: entering a stroke through
//      its end records `reversed` (the draw map's flag).
import type { WhiteboardAsset } from "../assets";
import { extractAsset } from "../assets";
import { pathSegments, totalLength } from "../svg";
import type { ReconstructedElementManifest } from "./contract";

export const WB_RECON_SEQUENCING_VERSION = "wb-recon-sequencing-1";

export interface SequencedStroke {
  id: string;
  /** The logical visual part this stroke belongs to (obj-N). */
  groupId: string;
  /** The sequence position (0-based, across ALL compiled elements). */
  order: number;
  /** True when the stroke draws from its END point (draw map's flag). */
  reversed: boolean;
  /** Why this stroke sits where it sits (the review surface's evidence). */
  evidence: string[];
}

export interface SequenceResult {
  version: typeof WB_RECON_SEQUENCING_VERSION;
  /** The full compiled-element sequence (strokes, fills, labels). */
  sequence: SequencedStroke[];
  /** The detected logical parts (reading-order numbered). */
  groups: Array<{ groupId: string; strokeIds: string[] }>;
}

interface StrokeGeom {
  id: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  length: number;
  docIndex: number;
}

// ---------- geometry (measured, the drawable-ir facts at manifest scale) ----------

function strokeGeometry(asset: WhiteboardAsset, id: string, d: string, docIndex: number): StrokeGeom | null {
  try {
    const segs = pathSegments(d);
    if (segs.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const seg of segs) {
      for (const pt of seg.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    if (!Number.isFinite(minX)) return null;
    const first = segs[0].points[0];
    const lastSeg = segs[segs.length - 1];
    const last = lastSeg.points[lastSeg.points.length - 1];
    return {
      id,
      start: { x: first.x, y: first.y },
      end: { x: last.x, y: last.y },
      bbox: { minX, minY, maxX, maxY },
      length: totalLength(segs),
      docIndex,
    };
  } catch {
    return null;
  }
}

const gap = (a: StrokeGeom["bbox"], b: StrokeGeom["bbox"]): number => {
  const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX, 0);
  const dy = Math.max(a.minY - b.maxY, b.minY - a.maxY, 0);
  return Math.hypot(dx, dy);
};

// ---------- 1. grouping (union-find over bbox proximity) ----------

function groupStrokes(strokes: StrokeGeom[]): Array<{ groupId: string; members: StrokeGeom[] }> {
  if (strokes.length === 0) return [];
  const parent = strokes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number): void => {
    const ri = find(i), rj = find(j);
    if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj);
  };

  // The gap threshold scales with the strokes' own sizes: two MEDIUM strokes
  // 20 units apart are neighbors; two dots 20 units apart are not. This is
  // the whiteboard's visual-parsing economy (a face's eyes/mouth group; two
  // separate diagrams on one board don't).
  const sizes = strokes.map((s) => Math.max(s.bbox.maxX - s.bbox.minX, s.bbox.maxY - s.bbox.minY, s.length / 3));
  const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  const threshold = Math.max(avg * 0.45, 1e-6);

  for (let i = 0; i < strokes.length; i++) {
    for (let j = i + 1; j < strokes.length; j++) {
      const local = Math.max(sizes[i], sizes[j]);
      if (gap(strokes[i].bbox, strokes[j].bbox) <= Math.min(threshold, local * 0.6)) {
        union(i, j);
      }
    }
  }

  const components = new Map<number, StrokeGeom[]>();
  for (let i = 0; i < strokes.length; i++) {
    const root = find(i);
    const list = components.get(root) ?? [];
    list.push(strokes[i]);
    components.set(root, list);
  }
  // Deterministic numbering: components ordered by their bbox reading order
  // (min-x + min-y lexicographic; ties by the members' smallest docIndex).
  const ordered = [...components.values()].map((members) => ({
    minX: Math.min(...members.map((m) => m.bbox.minX)),
    minY: Math.min(...members.map((m) => m.bbox.minY)),
    firstDoc: Math.min(...members.map((m) => m.docIndex)),
    members,
  }));
  ordered.sort((a, b) => (a.minX !== b.minX ? a.minX - b.minX : a.minY !== b.minY ? a.minY - b.minY : a.firstDoc - b.firstDoc));
  return ordered.map((c, i) => ({ groupId: `obj-${i + 1}`, members: c.members }));
}

// ---------- 2+3. the sequence ----------

export interface SequenceInput {
  asset: WhiteboardAsset;
  manifest: ReconstructedElementManifest[];
}

/** Sequence one admitted candidate. PURE + deterministic. Fills keep the
 *  §8.4 dependency law (after their containing strokes); labels follow
 *  their nearest stroke; progressive strokes ride the grouped
 *  nearest-endpoint chain with per-stroke direction preservation. */
export function sequenceForAsset(input: SequenceInput): SequenceResult {
  const { asset, manifest } = input;
  const ex = extractAsset(asset);
  const pathById = new Map(ex.paths.map((p, i) => [p.id, { d: p.d, i }]));

  const strokeManifest = manifest.filter((m) => m.status === "progressive-stroke" && pathById.has(m.id));
  const strokes: StrokeGeom[] = [];
  for (const m of strokeManifest) {
    const rec = pathById.get(m.id);
    if (!rec) continue;
    const geom = strokeGeometry(asset, m.id, rec.d, rec.i);
    if (geom) strokes.push(geom);
  }

  const groups = groupStrokes(strokes);
  const groupIdOf = new Map<string, string>();
  for (const g of groups) for (const m of g.members) groupIdOf.set(m.id, g.groupId);

  const sequence: SequencedStroke[] = [];
  let order = 0;

  // Group-level chain, groups in reading order; INSIDE a group the greedy
  // nearest-endpoint walk minimizes pen travel deterministically.
  for (const g of groups) {
    const remaining = [...g.members];
    // Start point: the member whose START is top-left (deterministic; ties
    // by docIndex) — the whiteboard's natural "begin at the top-left".
    remaining.sort((a, b) =>
      a.start.y !== b.start.y ? a.start.y - b.start.y :
      a.start.x !== b.start.x ? a.start.x - b.start.x :
      a.docIndex - b.docIndex
    );
    const current = remaining.shift() as StrokeGeom;
    let pen = { ...current.end }; // the first stroke draws start→end
    sequence.push({
      id: current.id,
      groupId: g.groupId,
      order: order++,
      reversed: false,
      evidence: [`opens ${g.groupId} at its top-left start (${Math.round(current.start.x)}, ${Math.round(current.start.y)})`],
    });

    while (remaining.length > 0) {
      // The pen sits at `pen`; the nearest ENDPOINT of any unvisited member
      // wins. Ties: distance → start-before-end → docIndex (total, so the
      // sequence is stable).
      let best: { m: StrokeGeom; fromEnd: boolean; dist: number } | null = null;
      for (const m of remaining) {
        const dStart = Math.hypot(m.start.x - pen.x, m.start.y - pen.y);
        const dEnd = Math.hypot(m.end.x - pen.x, m.end.y - pen.y);
        for (const c of [ { fromEnd: false, dist: dStart }, { fromEnd: true, dist: dEnd } ]) {
          if (
            best === null ||
            c.dist < best.dist - 1e-9 ||
            (Math.abs(c.dist - best.dist) <= 1e-9 && !c.fromEnd && best.fromEnd) ||
            (Math.abs(c.dist - best.dist) <= 1e-9 && c.fromEnd === best.fromEnd && m.docIndex < best.m.docIndex)
          ) {
            best = { m, fromEnd: c.fromEnd, dist: c.dist };
          }
        }
      }
      if (!best) break; // unreachable — remaining is non-empty
      remaining.splice(remaining.indexOf(best.m), 1);
      pen = best.fromEnd ? { ...best.m.start } : { ...best.m.end };
      sequence.push({
        id: best.m.id,
        groupId: g.groupId,
        order: order++,
        reversed: best.fromEnd,
        evidence: [
          `pen travels ${Math.round(best.dist)} units from the previous stroke's tip${best.fromEnd ? " — the stroke draws from its end (direction preserved)" : ""}`,
        ],
      });
    }
  }

  // Fills + labels share one cursor AFTER the stroke chain: each fill slots
  // right after its LAST containing stroke (the §8.4 bbox-containment law,
  // now group-aware); fills without a container close the chain; labels
  // follow everything. Deterministic: fills in manifest order, labels in
  // manifest order, cursor monotonically increasing.
  const fillManifest = manifest.filter((m) => m.status === "fill-reveal" && m.pathIds.length > 0);
  const strokeGeomById = new Map(strokes.map((s) => [s.id, s]));
  const lastStrokeOrder = order - 1; // the chain's final position
  let cursor = order;
  for (const f of fillManifest) {
    const rec = pathById.get(f.id);
    const geom = rec ? strokeGeometry(asset, f.id, rec.d, rec.i) : null;
    let at = cursor;
    if (geom) {
      const containers: string[] = [];
      let containerLast = -1;
      for (const [id, s] of strokeGeomById) {
        if (
          s.bbox.minX - 4 <= geom.bbox.minX && s.bbox.maxX + 4 >= geom.bbox.maxX &&
          s.bbox.minY - 4 <= geom.bbox.minY && s.bbox.maxY + 4 >= geom.bbox.maxY
        ) {
          const pos = sequence.find((x) => x.id === id)?.order ?? -1;
          if (pos >= 0 && pos > containerLast) containerLast = pos;
          containers.push(id);
        }
      }
      if (containers.length > 0 && containerLast >= 0) {
        at = containerLast + 1;
        f.dependencies = containers;
        f.evidence = [...f.evidence, `contained by ${containers.join(", ")} — draws after them (group-aware §8.4 law)`];
      } else {
        f.evidence = [...f.evidence, "no containing stroke — draws after the stroke chain"];
      }
    }
    sequence.push({
      id: f.id,
      groupId: groupIdOf.get(f.id) ?? "fills",
      order: at,
      reversed: false,
      evidence: [],
    });
    // The cursor never regresses (two fills of one container stack after it).
    cursor = Math.max(cursor, at + 1);
  }

  // Labels: close the drawing (§8.4), after every stroke and fill.
  const labelManifest = manifest.filter((m) => m.status === "handwritten-text");
  for (const l of labelManifest) {
    sequence.push({
      id: l.id,
      groupId: "labels",
      order: cursor++,
      reversed: false,
      evidence: ["labels close the drawing (the §8.4 law)"],
    });
  }
  void lastStrokeOrder;

  // Renumber densely + keep the sequence sorted by order (ties by insertion).
  sequence.sort((a, b) => a.order - b.order);
  let pos = 0;
  for (const s of sequence) s.order = pos++;
  for (const s of sequence) if (s.evidence.length === 0) s.evidence = [`draws at position ${s.order + 1}`];

  return {
    version: WB_RECON_SEQUENCING_VERSION,
    sequence,
    groups: groups.map((g) => ({ groupId: g.groupId, strokeIds: g.members.map((m) => m.id) })),
  };
}
