import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { parseScenes } from "@/lib/ibismuh/story";
import {
  parseByteRange,
  readStockKeys,
  sanitizeStockQuery,
  sceneStockKey,
} from "@/lib/ibismuh/stock";
import { stat as storageStat, readStream as storageReadStream } from "@/lib/ibismuh/storage";
import { startJob, isJobRunning, lastJobError, jobFleetStatus } from "@/lib/ibismuh/jobs";
import { runStockSceneJob } from "@/lib/ibismuh/queue-handlers";
import { log } from "@/lib/ibismuh/log";

const routeLog = log.child({ mod: "stock-stream" });

type Ctx = { params: Promise<{ id: string; n: string }> };

// Stage 1 (task T-1.12): `n` must be a positive integer.
const ParamsSchema = z.object({
  id: z.string().min(1),
  n: z.coerce.number().int().positive(),
});

/**
 * GET — stream one scene's stock clip (drives the filmstrip hover preview).
 *
 * The 2026-12 review's ticket 9: this route no longer BUFFERS the whole clip
 * (the old readSceneStock → storage.get materialized every requested clip in
 * worker/request memory with a hard Content-Length). Delivery now rides the
 * storage driver's range-aware read API — local: fs.createReadStream with a
 * start/end window; s3: a presigned GET carrying the Range header — so a
 * seek in the preview costs the requested byte window, not the whole object.
 *
 * RFC 9110 §14.2 single-range law via parseByteRange:
 *   • a satisfiable window            → 206 + Content-Range (`bytes s-e/size`);
 *   • unsatisfiable                   → 416 + Content-Range: bytes * / size;
 *   • absent/malformed/multi-range    → header ignored, full 200 stream;
 *   • every response advertises Accept-Ranges so the browser can seek.
 * The cache stays bounded (private, max-age=60) — the clip URL is stable but
 * a re-search replaces the bytes under the same key.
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

  const key = await sceneStockKey(id, index);
  if (!key)
    return NextResponse.json({ error: "No stock clip for this scene" }, { status: 404 });

  const meta = await storageStat(key);
  if (!meta || meta.size <= 0)
    return NextResponse.json({ error: "No stock clip for this scene" }, { status: 404 });

  const range = parseByteRange(req.headers.get("range"), meta.size);
  if (range === "not-satisfiable")
    return new NextResponse(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${meta.size}` },
    });

  const window = range === "invalid" ? undefined : range;
  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Content-Length": String(window ? window.end - window.start + 1 : meta.size),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=60",
  };
  if (window)
    headers["Content-Range"] = `bytes ${window.start}-${window.end}/${meta.size}`;

  try {
    const body = await storageReadStream(key, window);
    return new NextResponse(body, { status: window ? 206 : 200, headers });
  } catch (err) {
    // Driver-level failure (s3 presign/credentials drift, an object removed
    // in the stat→stream window) — an honest 502, never a truncated 200.
    // (A local-driver open failure after the headers are sent can still abort
    // the stream itself — the browser shows a broken preview; the TOCTOU
    // window between stat and stream is the accepted residual risk.)
    routeLog.warn("stock stream failed", {
      key,
      err: err instanceof Error ? err.message : err,
    });
    return NextResponse.json({ error: "Stock clip delivery failed" }, { status: 502 });
  }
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
