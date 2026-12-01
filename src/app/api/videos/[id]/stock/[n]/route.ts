import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseScenes } from "@/lib/ibismuh/story";
import { sceneStockKey, readStockKeys, sanitizeStockQuery } from "@/lib/ibismuh/stock";
import { deliverMedia } from "@/lib/ibismuh/media-delivery";
import { startJob, isJobRunning, lastJobError, jobFleetStatus } from "@/lib/ibismuh/jobs";
import { runStockSceneJob } from "@/lib/ibismuh/queue-handlers";

type Ctx = { params: Promise<{ id: string; n: string }> };

// Stage 1 (task T-1.12): `n` must be a positive integer.
const ParamsSchema = z.object({
  id: z.string().min(1),
  n: z.coerce.number().int().positive(),
});

/**
 * GET — stream one scene's stock clip (drives the filmstrip hover preview).
 *
 * S188 — the delivery rides THE ONE MEDIA-DELIVERY LAW (media-delivery.ts):
 * s3 → presigned 302 (bytes CDN→client), local → byte-range streaming
 * (Range → 206 + Content-Range, unsatisfiable → 416). The pre-S188 shape
 * read the WHOLE clip into a Buffer per request — one full copy per
 * concurrent viewer and no seeking, exactly the shape the storage driver
 * exists to prevent.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid scene index" }, { status: 400 });
  const { id } = parsed.data;
  const index = parsed.data.n;

  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  // Tenant scope proven above; deliverMedia 404s (null) on a missing object.
  const key = sceneStockKey(id, index);
  const delivered = key
    ? await deliverMedia(req, key, {
        contentType: "video/mp4",
        cacheControl: "private, max-age=60", // clips are replaced by re-search
      })
    : null;
  if (!delivered)
    return NextResponse.json({ error: "No stock clip for this scene" }, { status: 404 });
  return delivered;
}

/**
 * POST — (re)search stock footage for ONE scene as a background job.
 * Used by the per-scene "Find footage" button; replaces any existing clip.
 * Body (S4): { query?: string } — search with the user's exact words instead
 * of the scene-derived queries. Unsanitizable/absent → the derived queries.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid scene index" }, { status: 400 });
  const { id } = parsed.data;
  const index = parsed.data.n;
  const n = String(index);

  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const scenes = parseScenes(video.scenes);
  const scene = scenes.find((s) => s.index === index);
  if (!scene)
    return NextResponse.json({ error: `Scene ${n} does not exist` }, { status: 400 });

  const keys = await readStockKeys();
  if (!keys.pexels && !keys.pixabay)
    return NextResponse.json(
      { error: "No stock provider configured — add a free Pexels or Pixabay key in Settings → Stock footage" },
      { status: 400 }
    );

  // Job body is runStockSceneJob (queue-handlers.ts) — shared with the
  // crash-recovery handler; the entityId encodes the scene, the payload
  // carries the (re-sanitized there) user query override.
  const body = await req.json().catch(() => null);
  const queryOverride = sanitizeStockQuery(body?.query) ?? undefined;
  const jobKey = `${id}#scene${index}`;
  const accepted = await startJob(jobKey, "stock", () => runStockSceneJob(jobKey, { queryOverride }), {
    payload: { query: queryOverride ?? null },
  });

  // S151 — fleet truth for the status pair (the POST and this GET may run on
  // different serverless instances).
  const fleet = await jobFleetStatus(jobKey, "stock");
  return NextResponse.json(
    {
      accepted,
      generating: true,
      error: lastJobError(jobKey, "stock") ?? fleet.error,
      running: isJobRunning(jobKey, "stock") || fleet.active,
    },
    { status: accepted ? 202 : 200 }
  );
}
