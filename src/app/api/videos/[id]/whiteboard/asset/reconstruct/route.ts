import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { StorageQuotaError, put } from "@/lib/ibismuh/storage";
import { startJob } from "@/lib/ibismuh/jobs";
import { sniffRasterImage, WB_RASTER_MAX_BYTES, WB_RASTER_DIMENSION_MAX } from "@/lib/ibismuh/whiteboard/upload";
import { reconstructionPaths } from "@/lib/ibismuh/whiteboard/reconstruction/contract";
import { upsertCandidateIndexEntry } from "@/lib/ibismuh/whiteboard/reconstruction/index";
import { runReconstructionJob, type ReconstructionJobPayload } from "@/lib/ibismuh/whiteboard/reconstruction/job";
import { resolveReconstructionProvider } from "@/lib/ibismuh/whiteboard/reconstruction/unlimited-svg-provider";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Unlimited-SVG reconstruction lane — create a reconstruction JOB for a
 * reference image (master prompt §6; the P0-7 AI-illustration bridge's
 * route pattern, mirrored deliberately).
 *
 * POST multipart/form-data { file: PNG|JPEG, temperature?, maxTokens? } →
 *   1. the SAME transport walls as a raster upload (byte cap, magic-byte
 *      sniff, dimension ceiling) — the image that ENTERS is ordinary;
 *   2. a pre-flight provider check (503 with the readable reason when the
 *      reconstruction worker is not configured — never a silent queue);
 *   3. the reference stored tenant-scoped under
 *      {videoId}/whiteboard/reconstruction/{candidateId}/source;
 *   4. ONE additive job kind on the EXISTING lease queue — the web process
 *      never touches inference (master prompt §3.7/§3.8);
 *   5. the worker runs preprocess → provider → census → normalize → THE
 *      WALL → classify; the candidate lands awaiting author review.
 *
 * 202 { accepted, candidateId } — the candidate is NOT an asset; approval
 * is a separate explicit act (the /reconstruction/[candidateId] route).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  // The pre-flight: availability is a CONFIG fact, refused readably here so
  // a misconfigured deployment names its own fix instead of queueing a job
  // destined to fail.
  const provider = resolveReconstructionProvider();
  if (!provider) {
    return NextResponse.json(
      {
        error:
          "the reconstruction worker is not configured — set IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT to enable it. Approved assets keep rendering; nothing else is affected.",
      },
      { status: 503 }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data"))
    return NextResponse.json(
      { error: "Send the reference image as multipart/form-data with a 'file' field" },
      { status: 400 }
    );
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0)
    return NextResponse.json({ error: "Attach a PNG, JPEG or WebP reference image in the 'file' field" }, { status: 400 });
  if (file.size > WB_RASTER_MAX_BYTES)
    return NextResponse.json(
      { error: `Reference is ${Math.round(file.size / 1024 / 1024)} MB — the limit is ${WB_RASTER_MAX_BYTES / 1024 / 1024} MB` },
      { status: 400 }
    );
  const raw = Buffer.from(await file.arrayBuffer());
  const sniff = sniffRasterImage(raw);
  if (!sniff)
    return NextResponse.json({ error: "not a PNG, JPEG or WebP image (the magic bytes say so)" }, { status: 400 });
  if (sniff.width > WB_RASTER_DIMENSION_MAX || sniff.height > WB_RASTER_DIMENSION_MAX)
    return NextResponse.json(
      { error: `the image is ${sniff.width}×${sniff.height}px — the ceiling is ${WB_RASTER_DIMENSION_MAX}px on an axis` },
      { status: 400 }
    );

  const body = (await req.json().catch(() => null)) as { temperature?: number; maxTokens?: number; modelRevision?: string } | null;
  const temperature = typeof body?.temperature === "number" && Number.isFinite(body.temperature) ? body.temperature : undefined;
  const maxTokens = typeof body?.maxTokens === "number" && Number.isFinite(body.maxTokens) ? Math.round(body.maxTokens) : undefined;
  const modelRevision = typeof body?.modelRevision === "string" && body.modelRevision.trim() ? body.modelRevision.trim() : undefined;

  const candidateId = `rc-${randomUUID()}`;
  const paths = reconstructionPaths(id, candidateId);
  const mime = sniff.format === "jpeg" ? "image/jpeg" : sniff.format === "webp" ? "image/webp" : "image/png";
  try {
    await put(paths.source, raw);
  } catch (err) {
    if (err instanceof StorageQuotaError)
      return NextResponse.json({ error: err.message }, { status: 413 });
    throw err;
  }

  const payload: ReconstructionJobPayload = {
    candidateId,
    sourceKey: paths.source,
    mime,
    options: { temperature, maxTokens, modelRevision },
    requestedBy: auth.ctx.userId,
  };
  const accepted = await startJob(id, "reconstruction", () => runReconstructionJob(id, payload), {
    payload,
    idempotencyKey: `recon:${id}:${candidateId}`,
  });
  // The index entry lands BEFORE the response — a 202 always names a
  // candidate the list route can already see (queued → running → completed
  // / failed; the receipt remains the candidate-lifecycle authority).
  await upsertCandidateIndexEntry(id, {
    candidateId,
    status: "queued",
    createdAt: new Date().toISOString(),
    requestedBy: auth.ctx.userId,
    sourceMime: mime,
  });
  return NextResponse.json(
    { accepted, candidateId, status: "queued" },
    { status: accepted ? 202 : 200 }
  );
}
