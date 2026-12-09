// S69 — the Whiteboard Engine: the uploaded-asset STORE (E9 Phase C /
// E11 §7 gates 6–7 — the server half of the upload path).
//
// One manifest row + one storage object per upload:
//   manifest: WhiteboardAssetUpload (videoId × assetId unique, org-scoped,
//             carrying the sniffed viewBox + bytes + provenance)
//   object:   <videoId>/whiteboard/assets/<assetId>.svg (the SANITIZED
//             fragment — gates 1–4 already ran before anything is stored)
//
// `loadVideoLibrary` is the ONE seam every consumer uses — the GET/PUT/
// scaffold/render routes and the render job — so the editor, the validator
// and the renderer agree on the asset universe by construction (the same
// one-merge law the frame plan rides).
//
// Quota (gate 6): bytes ride storage.put's per-org assertQuota (every
// non-system put passes it); asset COUNT walls are checked by the route
// through the manifest queries below.
import { db } from "@/lib/ibismuh/tenant-db";
import { get, put, remove } from "@/lib/ibismuh/storage";
import { loadLibrary, type WhiteboardAsset } from "./assets";
import type { TracedUploadMeta } from "./upload";
import {
  WB_UPLOADS_PER_ORG,
  WB_UPLOADS_PER_VIDEO,
} from "./upload";
import { applyDrawMap, commandCountsFor } from "./path-authoring/draw-map";
import { readDrawMap } from "./path-authoring/draw-map-store";

/** The storage key of a video's uploaded asset (§7 gate 7 layout). */
export function whiteboardAssetKey(videoId: string, assetId: string): string {
  return `${videoId}/whiteboard/assets/${assetId}.svg`;
}

export interface WhiteboardUploadRow {
  id: string;
  videoId: string;
  assetId: string;
  viewBoxW: number;
  viewBoxH: number;
  bytes: number;
  uploadedBy: string;
  createdAt: Date;
  /** P0 — the trace provenance (JSON TEXT column; parsed, additive,
   *  absent on pre-P0 rows). The compact meta per the plan's P0-4: the
   *  original raster is NOT persisted (trace-only flow) — this receipt is
   *  the provenance record; re-upload regenerates deterministically.
   *  AI-generated assets additionally carry prompt + policyId (P0-7). */
  traced?: TracedUploadMeta;
}

/** Normalize a raw Prisma row to the manifest shape: the `traced` TEXT
 *  column parses to its JSON shape when present; absent/corrupt degrades
 *  to no provenance (metadata is never load-bearing). */
function toUploadRow(r: { traced: string | null } & Omit<WhiteboardUploadRow, "traced">): WhiteboardUploadRow {
  const { traced, ...rest } = r;
  if (!traced) return rest as WhiteboardUploadRow;
  try {
    return { ...rest, traced: JSON.parse(traced) as TracedUploadMeta };
  } catch {
    return rest as WhiteboardUploadRow;
  }
}

/** The manifest rows for one video (oldest first — palette order). */
export async function listVideoUploads(videoId: string): Promise<WhiteboardUploadRow[]> {
  const rows = await db.whiteboardAssetUpload.findMany({
    where: { videoId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toUploadRow);
}

/** Gate 6 count walls: per-video + per-org asset counts (bytes ride put). */
export async function uploadCountWalls(
  organizationId: string,
  videoId: string
): Promise<{ videoCount: number; orgCount: number; videoCap: number; orgCap: number }> {
  const [videoCount, orgCount] = await Promise.all([
    db.whiteboardAssetUpload.count({ where: { videoId } }),
    db.whiteboardAssetUpload.count({ where: { organizationId } }),
  ]);
  return { videoCount, orgCount, videoCap: WB_UPLOADS_PER_VIDEO, orgCap: WB_UPLOADS_PER_ORG };
}

/** Store the sanitized fragment + write the manifest row (gates 6–7; the
 *  caller has already run gates 1–5). storage.put enforces the per-org BYTE
 *  quota; the route checked the COUNT walls before calling this.
 *  P0: `tracedMeta` records the raster-to-stroke provenance (or the AI
 *  bridge's prompt + policy) on the row — additive, optional, JSON-TEXT
 *  (the house law keeps the column TEXT so SQLite and Postgres match). */
export async function saveVideoUpload(
  video: { id: string; organizationId: string },
  asset: WhiteboardAsset,
  uploadedBy: string,
  tracedMeta?: TracedUploadMeta
): Promise<WhiteboardUploadRow> {
  const bytes = Buffer.byteLength(asset.svg, "utf8");
  await put(whiteboardAssetKey(video.id, asset.id), Buffer.from(asset.svg, "utf8"));
  const created = await db.whiteboardAssetUpload.create({
    data: {
      organizationId: video.organizationId,
      videoId: video.id,
      assetId: asset.id,
      viewBoxW: asset.viewBox.w,
      viewBoxH: asset.viewBox.h,
      bytes,
      uploadedBy,
      ...(tracedMeta ? { traced: JSON.stringify(tracedMeta) } : {}),
    },
  });
  return toUploadRow(created);
}

/** Delete one upload (manifest row + object). Returns false when the assetId
 *  has no row on this video. The route guards project references BEFORE
 *  calling this — deleting a referenced asset would silently invalidate the
 *  doc on the next save. */
export async function deleteVideoUpload(videoId: string, assetId: string): Promise<boolean> {
  const row = await db.whiteboardAssetUpload.findUnique({
    where: { videoId_assetId: { videoId, assetId } },
  });
  if (!row) return false;
  await db.whiteboardAssetUpload.delete({ where: { id: row.id } });
  await remove(whiteboardAssetKey(videoId, assetId)).catch(() => {});
  return true;
}

/** S137 — idempotent upsert for the scaffold's GENERATED cards: the same
 *  per-video assetId is rewritten on every scaffold (fresh topic, force
 *  regenerate) instead of colliding with the unique (videoId × assetId)
 *  manifest key. The bytes are engine-built (escaped, fixed markup) — the
 *  sanitizer gates the UPLOAD route, not this seam. */
export async function replaceVideoUpload(
  video: { id: string; organizationId: string },
  asset: WhiteboardAsset,
  uploadedBy: string
): Promise<WhiteboardUploadRow> {
  await db.whiteboardAssetUpload.deleteMany({
    where: { videoId: video.id, assetId: asset.id },
  });
  await remove(whiteboardAssetKey(video.id, asset.id)).catch(() => {});
  return saveVideoUpload(video, asset, uploadedBy);
}

export interface VideoLibrary {
  /** The merged library — built-ins + this video's uploads. */
  lib: ReturnType<typeof loadLibrary>;
  /** The manifest rows (palette provenance + ordering). */
  uploads: WhiteboardUploadRow[];
  /** The loaded upload assets, keyed by assetId — the wire payload's
   *  viewBox + sanitized svg (what the editor needs and the built-ins
   *  already ship in the bundle). */
  uploadedAssets: Map<string, WhiteboardAsset>;
  /** W3: uploads the stroke-authored validator excluded at load
   *  (warn-and-exclude — additive; consumers that never read it are
   *  untouched, the studio may surface the reasons). */
  warnings: { assetId: string; reasons: string[] }[];
  /** The parity review's Phase 2 — the authored draw maps this load
   *  applied (assetId → the map). Consumers that never read it are
   *  untouched; the draw-map editor route reads it for round-trips. */
  drawMaps: Map<string, import("./path-authoring/draw-map").WhiteboardDrawMap>;
}

/** Load a video's library: built-ins + its uploads, through the ONE merge
 *  (§7 gate 7). A storage object that has vanished (an operator-side sweep,
 *  a driver hiccup) is skipped honestly — its manifest row stays, the asset
 *  just stops validating until re-uploaded; a load that THREW would take
 *  the whole studio down with it.
 *
 * THE DRAW-MAP DERIVATION (the parity review's Phase 2): an upload with an
 * authored map loads as the DERIVED fragment — applyDrawMap over the
 * pristine bytes (one pure derivation, the source law). A corrupt or
 * ghost-referencing map degrades to the pristine fragment + a load warning
 * (the studio may surface it; the map's JSON stays untouched for repair). */
export async function loadVideoLibrary(videoId: string): Promise<VideoLibrary> {
  const uploads = await listVideoUploads(videoId);
  const list: WhiteboardAsset[] = [];
  const drawMaps = new Map<string, import("./path-authoring/draw-map").WhiteboardDrawMap>();
  // Per-call warnings (a module-level accumulator would leak across
  // concurrent loads — the house's own load law keeps the seam pure).
  const drawLoadWarnings: { assetId: string; reasons: string[] }[] = [];
  for (const row of uploads) {
    try {
      const buf = await get(whiteboardAssetKey(videoId, row.assetId));
      const pristine = buf.toString("utf8");
      let svg = pristine;
      let appliedMap: import("./path-authoring/draw-map").WhiteboardDrawMap | undefined;
      try {
        const read = await readDrawMap(videoId, row.assetId, pristine, commandCountsFor(pristine));
        if (read && "map" in read) {
          const derived = applyDrawMap(pristine, read.map);
          if (derived !== null) {
            svg = derived;
            appliedMap = read.map;
          } else {
            // The map no longer covers the stored fragment (the bytes
            // changed under the map) — degrade to pristine, keep the map
            // JSON for the editor's repair, warn.
            drawLoadWarnings.push({
              assetId: row.assetId,
              reasons: ["the authored draw map no longer covers the stored fragment — the pristine art loads"],
            });
          }
        } else if (read && "error" in read) {
          drawLoadWarnings.push({ assetId: row.assetId, reasons: [read.error] });
        }
      } catch {
        /* the map read itself threw (storage hiccup) — pristine loads */
      }
      if (appliedMap !== undefined) drawMaps.set(row.assetId, appliedMap);
      // WB-RECON M3 — approved reconstruction assets re-attach their
      // COMPILED engine fields from the row's provenance block
      // (saveVideoUpload persists fragment bytes only; the compiled
      // drawOrder/penGroups/role/textMode ride the row). Absent meta or a
      // corrupt block degrades to a plain upload asset (metadata is never
      // load-bearing — the store's own law).
      const reconCompiled =
        row.uploadedBy === "reconstruction"
          ? row.traced?.reconstruction?.compiled
          : undefined;
      const validCompiled =
        reconCompiled &&
        Array.isArray(reconCompiled.drawOrder) &&
        reconCompiled.drawOrder.every((id) => typeof id === "string")
          ? reconCompiled
          : undefined;
      list.push({
        id: row.assetId,
        viewBox: { w: row.viewBoxW, h: row.viewBoxH },
        // P0 — traced uploads carry the tag so the schedulers' cap + fade
        // law (WB_TRACED_STROKES_PER_PLACEMENT) recognizes them; the
        // tag rides the ROW (provenance), not the stored fragment.
        // Reconstruction lane: approved candidates carry their own tag
        // (different provenance, different budget law — the traced cap is
        // a TRACE-flow law, not a reconstruction one).
        tags:
          row.uploadedBy === "reconstruction"
            ? ["upload", "reconstructed"]
            : row.traced
              ? ["upload", "traced"]
              : ["upload"],
        svg,
        ...(validCompiled
          ? {
              drawOrder: validCompiled.drawOrder,
              ...(Object.keys(validCompiled.penGroups ?? {}).length > 0
                ? { penGroups: validCompiled.penGroups }
                : {}),
              role: validCompiled.role as WhiteboardAsset["role"],
              ...(validCompiled.textMode ? { textMode: validCompiled.textMode } : {}),
            }
          : {}),
      });
    } catch {
      /* object gone — the row stays, the asset stops validating */
    }
  }
  const lib = loadLibrary(list);
  return {
    lib,
    uploads,
    uploadedAssets: new Map(list.map((a) => [a.id, a])),
    warnings: [...lib.warnings, ...drawLoadWarnings],
    drawMaps,
  };
}
