// path-authoring/draw-map-store.ts — the AUTHORED DRAW MAP's persistence
// (the parity review's Phase 2: the Doodly-class imported-art workflow's
// server half).
//
// THE SOURCE LAW (draw-map.ts's own header, extended to storage): the store
// keeps the PRISTINE sanitized fragment (the upload object, gates 1–4
// already ran) AND the editable stroke graph as a SEPARATE JSON object —
// the map is the creative data, never baked into the stored bytes. The
// effective fragment is DERIVED at every library load through applyDrawMap
// (pure + deterministic), so:
//   · the editor can re-order, reverse, split and hide strokes freely —
//     nothing is destructive, the original art is one DELETE away;
//   · the map's JSON is validated against the PRISTINE fragment's own path
//     ids on every write AND every load (the cover law — a map that
//     references ghosts or misses paths refuses, never half-applies);
//   · a corrupt/absent map degrades honestly: the pristine fragment loads
//     unwarned-less (the asset behaves exactly as pre-authoring), and the
//     corrupt map surfaces as a load warning (never a studio crash).
//
// Object layout (next to the fragment it authors):
//   <videoId>/whiteboard/assets/<assetId>.svg           (the pristine bytes)
//   <videoId>/whiteboard/assets/<assetId>.drawmap.json  (the authored graph)
//
// No manifest row: a draw map is an EDIT of an existing upload, not a
// first-class asset — the upload row's own lifecycle (delete cascades the
// map via the storage prefix; the route guards references) governs both.
import { get, put, remove } from "@/lib/ibismuh/storage";
import { whiteboardAssetKey } from "../asset-store";
import {
  drawMapPathIds,
  validateDrawMap,
  type WhiteboardDrawMap,
} from "./draw-map";

/** The storage key of one authored draw map (the fragment's sibling). */
export function whiteboardDrawMapKey(videoId: string, assetId: string): string {
  return `${whiteboardAssetKey(videoId, assetId)}.drawmap.json`;
}

/** Read one authored map (tolerant): null when absent; a VALIDATED map
 *  when present (the pristine fragment's path ids judge it — a corrupt
 *  or ghost-referencing map reads as null with the reason, the load
 *  degrades to pristine, the warning names it). */
export async function readDrawMap(
  videoId: string,
  assetId: string,
  pristineSvg: string,
  commandCounts: ReadonlyMap<string, number>
): Promise<{ map: WhiteboardDrawMap } | { error: string } | null> {
  let buf: Buffer;
  try {
    buf = await get(whiteboardDrawMapKey(videoId, assetId));
  } catch {
    return null; // no map — the pristine identity (the pre-authoring state)
  }
  let raw: unknown;
  try {
    raw = JSON.parse(buf.toString("utf8"));
  } catch {
    return { error: "the stored draw map is not valid JSON — the pristine fragment loads unwarned-less" };
  }
  const verdict = validateDrawMap(raw, assetId, drawMapPathIds(pristineSvg), commandCounts);
  if ("errors" in verdict) {
    return { error: verdict.errors[0] ?? "the stored draw map fails the cover law" };
  }
  return { map: verdict.map };
}

/** Write one authored map: the caller has ALREADY validated it against the
 *  pristine fragment (the route's gate — this seam stores, it does not
 *  judge; but the write re-validates fail-closed because storage could
 *  have drifted since the read). */
export async function writeDrawMap(
  videoId: string,
  assetId: string,
  map: WhiteboardDrawMap,
  pristineSvg: string,
  commandCounts: ReadonlyMap<string, number>
): Promise<void> {
  const verdict = validateDrawMap(map, assetId, drawMapPathIds(pristineSvg), commandCounts);
  if ("errors" in verdict) {
    throw new Error(verdict.errors[0] ?? "the draw map fails the cover law");
  }
  await put(
    whiteboardDrawMapKey(videoId, assetId),
    Buffer.from(JSON.stringify(map), "utf8")
  );
}

/** Delete one authored map (the "reset to pristine" seam). Absent = a
 *  no-op (idempotent — the delete button works twice). */
export async function deleteDrawMap(videoId: string, assetId: string): Promise<void> {
  await remove(whiteboardDrawMapKey(videoId, assetId)).catch(() => {
    /* absent — the pristine identity already holds */
  });
}
