import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { get } from "@/lib/ibismuh/storage";
import { whiteboardAssetKey } from "@/lib/ibismuh/whiteboard/asset-store";
import {
  applyDrawMap,
  commandCountsFor,
  drawMapFromPaths,
  drawMapPathIds,
  validateDrawMap,
} from "@/lib/ibismuh/whiteboard/path-authoring/draw-map";
import {
  deleteDrawMap,
  readDrawMap,
  writeDrawMap,
} from "@/lib/ibismuh/whiteboard/path-authoring/draw-map-store";

type Ctx = { params: Promise<{ id: string; assetId: string }> };

/**
 * The AUTHORED DRAW MAP route (the parity review's Phase 2 — the
 * Doodly-class imported-art workflow's server seam): one upload's editable
 * stroke graph, read / written / reset.
 *
 * THE SCOPE LAW: draw maps author UPLOADS only — the built-in library is
 * frozen (the W3 golden pins judge its exact fragments; a user-authored
 * map would fork every consumer's geometry). A map on a built-in id
 * refuses 404.
 *
 * THE SOURCE LAW (draw-map.ts / draw-map-store.ts): the pristine fragment
 * stays byte-identical in storage; the map rides beside it as JSON; the
 * effective fragment is DERIVED at every library load (applyDrawMap —
 * pure, deterministic). A map that no longer covers the stored fragment
 * (re-upload under the same id) degrades to pristine + a load warning —
 * never a broken studio.
 *
 * GET    → { map, initial, pathIds, commandCounts, derivedSvg? }
 *          `map` is the STORED map when one exists, else the pristine
 *          identity (drawMapFromPaths — document order). `initial` says
 *          which. `pathIds` + `commandCounts` are the editor's split
 *          bounds. `derivedSvg` rides when a stored map exists (the
 *          preview IS the export's geometry — one derivation).
 * PUT    { map } → validated against the PRISTINE fragment's own path ids
 *          (the cover law: strokes ∪ hidden === the fragment's ids; split
 *          bounds inside each path's command range) → stored. The stored
 *          bytes never change.
 * DELETE → the map object is removed (idempotent) — the pristine identity
 *          returns on the next load. The uploaded FRAGMENT is untouched.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id, assetId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const upload = await db.whiteboardAssetUpload.findUnique({
    where: { videoId_assetId: { videoId: id, assetId } },
  });
  if (!upload) {
    return NextResponse.json(
      { error: `No uploaded asset "${assetId}" on this video (draw maps author uploads only — the built-in library is frozen)` },
      { status: 404 }
    );
  }

  let pristine: string;
  try {
    pristine = (await get(whiteboardAssetKey(id, assetId))).toString("utf8");
  } catch {
    return NextResponse.json({ error: "The asset's stored fragment is gone — re-upload first" }, { status: 409 });
  }

  const pathIds = drawMapPathIds(pristine);
  const counts = commandCountsFor(pristine);
  const read = await readDrawMap(id, assetId, pristine, counts);
  if (read && "error" in read) {
    return NextResponse.json(
      { error: read.error, initial: drawMapFromPaths(assetId, [...pathIds].map((pid) => ({ id: pid }))), pathIds: [...pathIds], commandCounts: Object.fromEntries(counts) },
      { status: 409 }
    );
  }

  const stored = read && "map" in read ? read.map : null;
  const map = stored ?? drawMapFromPaths(assetId, [...pathIds].map((pid) => ({ id: pid })));
  return NextResponse.json({
    map,
    initial: stored === null,
    pathIds: [...pathIds],
    commandCounts: Object.fromEntries(counts),
    ...(stored ? { derivedSvg: applyDrawMap(pristine, stored) } : {}),
  });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id, assetId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const upload = await db.whiteboardAssetUpload.findUnique({
    where: { videoId_assetId: { videoId: id, assetId } },
  });
  if (!upload) {
    return NextResponse.json(
      { error: `No uploaded asset "${assetId}" on this video (draw maps author uploads only — the built-in library is frozen)` },
      { status: 404 }
    );
  }

  const body = (await req.json().catch(() => null)) as { map?: unknown } | null;
  if (!body || body.map === undefined) {
    return NextResponse.json({ error: "Pass { map: WhiteboardDrawMap }" }, { status: 400 });
  }

  let pristine: string;
  try {
    pristine = (await get(whiteboardAssetKey(id, assetId))).toString("utf8");
  } catch {
    return NextResponse.json({ error: "The asset's stored fragment is gone — re-upload first" }, { status: 409 });
  }

  // The gate: the cover law + the split bounds, judged against the
  // PRISTINE fragment's own ids — the validator's errors go back verbatim.
  const verdict = validateDrawMap(body.map, assetId, drawMapPathIds(pristine), commandCountsFor(pristine));
  if ("errors" in verdict) {
    return NextResponse.json({ errors: verdict.errors }, { status: 400 });
  }

  await writeDrawMap(id, assetId, verdict.map, pristine, commandCountsFor(pristine));
  return NextResponse.json({
    map: verdict.map,
    derivedSvg: applyDrawMap(pristine, verdict.map),
  });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id, assetId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const upload = await db.whiteboardAssetUpload.findUnique({
    where: { videoId_assetId: { videoId: id, assetId } },
  });
  if (!upload) {
    return NextResponse.json(
      { error: `No uploaded asset "${assetId}" on this video (draw maps author uploads only)` },
      { status: 404 }
    );
  }

  await deleteDrawMap(id, assetId);
  return NextResponse.json({ ok: true, reset: "the pristine fragment loads on the next library read" });
}
