// path-authoring/draw-map.ts — the AUTHORED DRAW MAP (the parity review's
// Phase 2: the Doodly-class imported-art workflow — "click points to set
// draw order, split strokes, reverse direction, preview the hand route,
// and save the authored draw map").
//
// THE SOURCE LAW (the review's own engineering decision): the store keeps
// the PRISTINE sanitized fragment AND the editable stroke graph — the map
// is the creative data, never baked into the stored bytes. The effective
// fragment is DERIVED at every library load through applyDrawMap (pure +
// deterministic), so:
//   · the editor can re-order, reverse, split and hide strokes freely —
//     nothing is destructive, the original art is one DELETE away;
//   · the engine, the editor and the renderer all ride the SAME derived
//     fragment (one merge law — the derived asset registers through the
//     exact loadLibrary path every built-in rides);
//   · the map's stroke list references the PRISTINE fragment's path ids;
//     a split materializes `<id>` + `<id>-b` at load, deterministically.
//
// THE ONE-STROKE LAW (the merge refusal): the engine's W3 validator admits
// only single-M strokes, so MERGING two strokes is refused by design — the
// merged d would carry two subpaths and the asset would stop registering.
// The honest authoring surface splits, reverses, reorders and hides; it
// does not fuse.
//
// Laws (pinned by scripts/test-whiteboard-path-authoring.mts):
//   · PURE — string → string, graph → graph; no fs, no clock, no DOM,
//     no randomness; client-safe (no node: imports).
//   · TOTAL — applyDrawMap covers every path id exactly once (strokes ∪
//     hidden === the fragment's path ids); a map that names a ghost or
//     misses a path refuses (null), never a silently reordered fragment.
//   · DETERMINISTIC — same fragment, same map → the same derived
//     fragment byte for byte (the preview IS the export's geometry).
//   · CHARSET — a split's second stroke derives `<id>-b` (the id law
//     holds: no --, no ::, validWhiteboardId passes).
import { fmt2, parsePathData, reversePathD } from "../svg";

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

export const DRAW_MAP_VERSION = 1;

/** One authored stroke of the graph (over the PRISTINE fragment's ids). */
export interface WhiteboardDrawMapStroke {
  /** The pristine fragment's path id (a split's second part derives
   *  `<id>-b` at materialization — never stored as its own row). */
  id: string;
  /** The draw position (0-based; the applier emits strokes in this order). */
  order: number;
  /** The stroke draws from its END point (reversePathD at materialization). */
  reversed?: boolean;
  /** Split the stroke at this COMMAND ENTRY boundary (the parsePathData
   *  entry list): commands [0, splitAt) stay with `<id>`, the remainder
   *  materializes as `<id>-b` starting from the boundary point. One split
   *  per stroke (splitting a part is a fresh decision on the pristine
   *  ids; clear the split first via unsplitStroke). */
  splitAt?: number;
}

/** The authored draw map: the editable stroke graph + the hidden set. */
export interface WhiteboardDrawMap {
  version: typeof DRAW_MAP_VERSION;
  /** The upload asset id the map authors. */
  assetId: string;
  /** The strokes (the order field is the draw truth, not the array order). */
  strokes: WhiteboardDrawMapStroke[];
  /** The path ids the authored art hides (excluded from the derived
   *  fragment — and from the drawable index at load). */
  hidden: string[];
}

/** Build the initial map over a pristine fragment's extracted paths
 *  (document order = draw order — the pre-authoring identity). */
export function drawMapFromPaths(assetId: string, paths: readonly { id: string }[]): WhiteboardDrawMap {
  return {
    version: DRAW_MAP_VERSION,
    assetId,
    strokes: paths.map((p, i) => ({ id: p.id, order: i })),
    hidden: [],
  };
}

/** The path ids of a pristine fragment (the map's universe — the cover
 *  law's judge). One regex over the sanitized fragment; the sanitizer's
 *  own charset law guarantees the id attribute is well-formed on every
 *  path that carries one. PURE. */
export function drawMapPathIds(svg: string): Set<string> {
  const ids = new Set<string>();
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    const id = /\sid="([^"]+)"/.exec(m[0])?.[1];
    if (id) ids.add(id);
  }
  return ids;
}

/** The per-path command-ENTRY count of a fragment's paths (the split
 *  bounds' unit of account — the store computes it once and passes it
 *  everywhere). */
export function commandCountsFor(svg: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    const tag = m[0];
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    const d = /\sd="([^"]+)"/.exec(tag)?.[1];
    if (!id || !d) continue;
    counts.set(id, parsePathData(d).length);
  }
  return counts;
}

/** The tolerant parse: the raw stored JSON → a validated map over the
 *  PRISTINE fragment's path ids, or the named errors. The cover law is
 *  checked here (strokes ∪ hidden === the fragment's ids) and the command
 *  bounds of every split. Returns { map } or { errors }. */
export function validateDrawMap(
  raw: unknown,
  assetId: string,
  pathIds: ReadonlySet<string>,
  commandCounts: ReadonlyMap<string, number>
): { map: WhiteboardDrawMap } | { errors: string[] } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: ["the draw map must be a JSON object"] };
  }
  const r = raw as Record<string, unknown>;
  if (r.version !== DRAW_MAP_VERSION) {
    return { errors: [`the draw map must carry version ${DRAW_MAP_VERSION} (got ${String(r.version)})`] };
  }
  if (r.assetId !== assetId) {
    return { errors: [`the draw map names asset "${String(r.assetId)}", not "${assetId}"`] };
  }
  if (!Array.isArray(r.strokes) || r.strokes.length === 0) {
    return { errors: ["the draw map's strokes must be a non-empty list"] };
  }
  const strokes: WhiteboardDrawMapStroke[] = [];
  for (const s of r.strokes) {
    const row = s as Record<string, unknown> | null;
    if (row === null || typeof row !== "object") {
      return { errors: ["every stroke must be an object"] };
    }
    if (typeof row.id !== "string" || !pathIds.has(row.id)) {
      return { errors: [`stroke "${String(row.id).slice(0, 40)}" is not a path of the pristine asset`] };
    }
    if (typeof row.order !== "number" || !Number.isInteger(row.order) || row.order < 0) {
      return { errors: [`stroke "${row.id}" carries a junk order`] };
    }
    const stroke: WhiteboardDrawMapStroke = { id: row.id, order: row.order };
    if (row.reversed !== undefined) {
      if (typeof row.reversed !== "boolean") {
        return { errors: [`stroke "${row.id}" carries a junk reversed flag`] };
      }
      if (row.reversed) stroke.reversed = true;
    }
    if (row.splitAt !== undefined) {
      if (typeof row.splitAt !== "number" || !Number.isInteger(row.splitAt)) {
        return { errors: [`stroke "${row.id}" carries a junk splitAt`] };
      }
      const total = commandCounts.get(row.id);
      if (total === undefined || row.splitAt < 1 || row.splitAt >= total) {
        return { errors: [`stroke "${row.id}" splits at ${String(row.splitAt)}, outside the path's 1..${total === undefined ? "?" : total - 1} command range`] };
      }
      stroke.splitAt = row.splitAt;
    }
    strokes.push(stroke);
  }
  // The order field is the truth: it must be a permutation of 0..n-1.
  const orders = strokes.map((s) => s.order).sort((a, b) => a - b);
  if (orders.some((o, i) => o !== i)) {
    return { errors: ["the strokes' orders must be a permutation of 0..n-1 (no gaps, no duplicates)"] };
  }
  if (new Set(strokes.map((s) => s.id)).size !== strokes.length) {
    return { errors: ["a stroke may not appear twice in the map"] };
  }
  const hidden: string[] = [];
  if (r.hidden !== undefined) {
    if (!Array.isArray(r.hidden) || r.hidden.some((h) => typeof h !== "string")) {
      return { errors: ["hidden must be a list of path ids"] };
    }
    for (const h of r.hidden as string[]) {
      if (!pathIds.has(h)) {
        return { errors: [`hidden "${h.slice(0, 40)}" is not a path of the pristine asset`] };
      }
      hidden.push(h);
    }
  }
  // THE COVER LAW: strokes ∪ hidden === the fragment's path ids exactly —
  // every path is either a stroke or hidden; nothing else exists.
  const covered = new Set([...strokes.map((s) => s.id), ...hidden]);
  const missing = [...pathIds].filter((id) => !covered.has(id));
  if (missing.length > 0) {
    return {
      errors: [
        `the map misses ${missing.length} path(s) of the pristine asset (every path is either a stroke or hidden): ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}`,
      ],
    };
  }
  const strangers = [...covered].filter((id) => !pathIds.has(id));
  if (strangers.length > 0) {
    return { errors: [`the map names "${strangers[0]}", which the pristine asset does not carry`] };
  }
  return { map: { version: DRAW_MAP_VERSION, assetId, strokes, hidden } };
}

// ---------------------------------------------------------------------------
// The graph operations — the authoring verbs (pure, on the map)
// ---------------------------------------------------------------------------

/** The strokes in draw order (the map's row array may not be sorted). */
function sortedStrokes(map: WhiteboardDrawMap): WhiteboardDrawMapStroke[] {
  return [...map.strokes].sort((a, b) => a.order - b.order);
}

/** Move one stroke to a new draw position (the permutation law holds). */
export function reorderStroke(map: WhiteboardDrawMap, id: string, toOrder: number): WhiteboardDrawMap | null {
  const strokes = sortedStrokes(map);
  const idx = strokes.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const clamped = Math.max(0, Math.min(strokes.length - 1, Math.round(toOrder)));
  const [picked] = strokes.splice(idx, 1);
  strokes.splice(clamped, 0, picked);
  return { ...map, strokes: strokes.map((s, i) => ({ ...s, order: i })) };
}

/** Mark (or clear) one stroke's reversal — the hand rides the other end. */
export function reverseStroke(map: WhiteboardDrawMap, id: string): WhiteboardDrawMap | null {
  if (!map.strokes.some((s) => s.id === id)) return null;
  const strokes = map.strokes.map((s) =>
    s.id === id
      ? s.reversed
        ? { id: s.id, order: s.order, ...(s.splitAt !== undefined ? { splitAt: s.splitAt } : {}) }
        : { ...s, reversed: true }
      : s
  );
  return { ...map, strokes };
}

/**
 * Split one stroke at a command-entry boundary: the row gains `splitAt`
 * (materialization emits `<id>` for commands [0, splitAt) and `<id>-b` for
 * the remainder, starting at the boundary point). One split per stroke.
 * Refuses: unknown id, an already-split stroke, a boundary outside the
 * path's command range.
 */
export function splitStroke(
  map: WhiteboardDrawMap,
  id: string,
  splitAt: number,
  commandCounts: ReadonlyMap<string, number>
): WhiteboardDrawMap | null {
  if (!map.strokes.some((s) => s.id === id)) return null;
  if (map.strokes.some((s) => s.id === id && s.splitAt !== undefined)) return null;
  const total = commandCounts.get(id);
  if (total === undefined || !Number.isInteger(splitAt) || splitAt < 1 || splitAt >= total) {
    return null;
  }
  return {
    ...map,
    strokes: map.strokes.map((s) => (s.id === id ? { ...s, splitAt } : s)),
  };
}

/** Clear one stroke's split (the pristine single stroke returns). */
export function unsplitStroke(map: WhiteboardDrawMap, id: string): WhiteboardDrawMap | null {
  if (!map.strokes.some((s) => s.id === id)) return null;
  return {
    ...map,
    strokes: map.strokes.map((s) => {
      if (s.id !== id) return s;
      const { splitAt: _drop, ...rest } = s;
      return rest;
    }),
  };
}

/** Hide one stroke (the authored art drops it; the pristine bytes keep it).
 *  The LAST drawable stroke stays — an asset with nothing to draw is not
 *  an asset. */
export function hideStroke(map: WhiteboardDrawMap, id: string): WhiteboardDrawMap | null {
  if (!map.strokes.some((s) => s.id === id)) return null;
  if (map.strokes.length === 1) return null;
  return {
    ...map,
    strokes: map.strokes.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i })),
    hidden: [...map.hidden, id],
  };
}

/** Restore one hidden stroke (appends last in draw order). */
export function restoreStroke(map: WhiteboardDrawMap, id: string): WhiteboardDrawMap | null {
  if (!map.hidden.includes(id)) return null;
  return {
    ...map,
    strokes: [...map.strokes, { id, order: map.strokes.length }],
    hidden: map.hidden.filter((h) => h !== id),
  };
}

// ---------------------------------------------------------------------------
// The materialization — THE one derivation (preview ≡ load ≡ render)
// ---------------------------------------------------------------------------

/** Extract the fragment's path tags (id + d, document order). Anonymous
 *  paths (no id or no d) refuse — the map cannot cover what it cannot
 *  name (the same law extractAsset's index rides). */
function pathTagsOf(svg: string): { tag: string; id: string; d: string }[] | null {
  const tags: { tag: string; id: string; d: string }[] = [];
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    const tag = m[0];
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    const d = /\sd="([^"]+)"/.exec(tag)?.[1];
    if (!id || !d) return null;
    tags.push({ tag, id, d });
  }
  return tags;
}

/** The path tag with its d replaced (attribute-anchored, the house law). */
function setPathD(tag: string, d: string): string {
  return tag.replace(/\sd="([^"]+)"/, ` d="${d}"`);
}

/** Serialize parsed commands back to path data (the implicit-repeat groups
 *  stay grouped — parsePathData → serialize is identity-shaped). */
function serializeCommands(cmds: { cmd: string; args: number[] }[]): string {
  return cmds
    .map((c) => (c.args.length === 0 ? c.cmd : `${c.cmd} ${c.args.map((a) => fmt2(a)).join(" ")}`))
    .join(" ");
}

/** The current point AFTER the first k command entries (the split
 *  boundary). Full grammar tracker: absolute + relative M/L/H/V/C/S/Q/T/A/Z
 *  — exact, not flattened (the boundary point must be the TRUE endpoint or
 *  the split visibly kinks the stroke). */
function endpointAfterCommands(d: string, k: number): { x: number; y: number } | null {
  const cmds = parsePathData(d);
  if (k < 1 || k > cmds.length) return null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < k; i++) {
    const { cmd, args } = cmds[i];
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    const A = (n: number, anchor: number): number => (rel ? anchor + n : n);
    switch (upper) {
      case "M":
        x = A(args[0] ?? 0, x);
        y = A(args[1] ?? 0, y);
        sx = x;
        sy = y;
        break;
      case "L":
        x = A(args[0] ?? 0, x);
        y = A(args[1] ?? 0, y);
        break;
      case "H":
        x = A(args[0] ?? 0, x);
        break;
      case "V":
        y = A(args[0] ?? 0, y);
        break;
      case "C":
      case "S":
      case "Q":
      case "T":
        // All of these end at their LAST coordinate pair.
        x = A(args[args.length - 2] ?? 0, x);
        y = A(args[args.length - 1] ?? 0, y);
        break;
      case "A":
        x = A(args[5] ?? 0, x);
        y = A(args[6] ?? 0, y);
        break;
      case "Z":
        x = sx;
        y = sy;
        break;
      default:
        return null;
    }
  }
  return { x, y };
}

/**
 * Derive the effective fragment from the pristine one + the authored map:
 * the path slots emit in the MAP's draw order (reversed rides reversePathD;
 * a split emits `<id>` + `<id>-b` adjacently), the hidden ids drop, and
 * every NON-path element stays exactly where the pristine fragment kept it.
 * Returns null when the map does not cover the fragment's path ids exactly
 * (the caller refuses — the store keeps map and fragment in sync, so this
 * is a corruption signal, not a normal path). PURE + deterministic.
 */
export function applyDrawMap(svg: string, map: WhiteboardDrawMap): string | null {
  const tags = pathTagsOf(svg);
  if (tags === null) return null;
  const fragmentIds = tags.map((t) => t.id);
  const covered = [...map.strokes.map((s) => s.id), ...map.hidden];
  if (
    fragmentIds.length !== covered.length ||
    new Set(covered).size !== covered.length ||
    !covered.every((id) => fragmentIds.includes(id))
  ) {
    return null; // the cover law refuses
  }
  const byId = new Map(tags.map((t) => [t.id, t] as const));
  // The SLOT EMISSION: one string per stroke, in the MAP's draw order —
  // a whole stroke emits its one tag, a split emits BOTH parts joined
  // (one slot, two adjacent elements), a hidden stroke emits nothing (it
  // is not in the stroke list — the cover law's arithmetic holds:
  // strokes + hidden === the fragment's path slots). The slots fill IN
  // THE PLAN'S ORDER, which is what makes reordering real: the document
  // order IS the authored order; the trailing slots (the hidden ones)
  // emit nothing.
  const slotEmission: string[] = [];
  for (const stroke of sortedStrokes(map)) {
    const source = byId.get(stroke.id);
    if (source === undefined) return null;
    const d = stroke.reversed ? reversePathD(source.d) : source.d;
    if (stroke.splitAt === undefined) {
      slotEmission.push(setPathD(source.tag, d));
      continue;
    }
    const cmds = parsePathData(d);
    const k = stroke.splitAt;
    if (k < 1 || k >= cmds.length) return null;
    const boundary = endpointAfterCommands(d, k);
    if (boundary === null) return null;
    // THE CLOSED-STROKE LAW: a stroke that ends in Z closes to its OWN
    // subpath start — a tail that keeps the Z would close to the PART's
    // start (a degenerate retrace, and the W3 validator refuses one). The
    // split materializes both parts OPEN, and the tail's closing edge
    // becomes an EXPLICIT line back to the original subpath start — the
    // drawn geometry survives the split edge-for-edge.
    const closed = cmds[cmds.length - 1].cmd.toUpperCase() === "Z";
    const start = closed ? commandStart(cmds) : null;
    if (closed && start === null) return null;
    const partA = serializeCommands(cmds.slice(0, k));
    let tail = cmds.slice(k);
    if (closed && start !== null && tail[tail.length - 1].cmd.toUpperCase() === "Z") {
      tail = [...tail.slice(0, -1), { cmd: "L", args: [start.x, start.y] }];
    }
    const partB = `M ${fmt2(boundary.x)} ${fmt2(boundary.y)} ${serializeCommands(tail)}`.trim();
    slotEmission.push(
      setPathD(source.tag, partA) + setPathD(source.tag, partB).replace(/\sid="([^"]+)"/, ` id="${stroke.id}-b"`)
    );
  }
  // The assembly: each path slot takes the NEXT stroke's emission (the
  // plan's order fills the document's path slots in sequence; the
  // non-path content keeps its positions; the hidden tail slots emit
  // nothing). The cover law guarantees slots ≥ strokes.
  let idx = 0;
  return svg.replace(/<path\b[^>]*>/g, () => slotEmission[idx++] ?? "");
}

/** The FIRST M command's endpoint (the subpath start a closed stroke's Z
 *  returns to). Single-M strokes only (the W3 law). For the FIRST command
 *  the grammar's current point is the origin, so a relative m's args are
 *  already the absolute start — one arithmetic path, no second law. */
function commandStart(cmds: { cmd: string; args: number[] }[]): { x: number; y: number } | null {
  const first = cmds[0];
  if (first === undefined || first.cmd.toUpperCase() !== "M") return null;
  return { x: first.args[0] ?? 0, y: first.args[1] ?? 0 };
}
