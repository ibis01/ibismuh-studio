import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { StorageQuotaError, put, remove } from "@/lib/ibismuh/storage";
import { startJob } from "@/lib/ibismuh/jobs";
import { parseScenes, readSceneImage } from "@/lib/ibismuh/story";
import { sniffRasterImage, WB_RASTER_MAX_BYTES, WB_RASTER_DIMENSION_MAX } from "@/lib/ibismuh/whiteboard/upload";
import { reconstructionPaths } from "@/lib/ibismuh/whiteboard/reconstruction/contract";
import { upsertCandidateIndexEntry, removeCandidateIndexEntry } from "@/lib/ibismuh/whiteboard/reconstruction/index";
import { runReconstructionJob, type ReconstructionJobPayload } from "@/lib/ibismuh/whiteboard/reconstruction/job";
import { resolveReconstructionProvider } from "@/lib/ibismuh/whiteboard/reconstruction/unlimited-svg-provider";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Unlimited-SVG reconstruction lane — create a reconstruction JOB for a
 * reference image (master prompt §6; the P0-7 AI-illustration bridge's
 * route pattern, mirrored deliberately).
 *
 * POST multipart/form-data { file: PNG|JPEG|WebP } XOR { scene: <index> }
 *   plus optional fields temperature?, maxTokens?, modelRevision? →
 *   1. the SAME transport walls as a raster upload (byte cap, magic-byte
 *      sniff, dimension ceiling) — the image that ENTERS is ordinary. A
 *      `scene` request reads the video's OWN stored storyboard image
 *      through the existing storage seam (readSceneImage) and runs the
 *      identical walls on its actual bytes — the explicit
 *      "storyboard image → drawable asset" workflow, never triggered by
 *      the ordinary storyboard upload itself;
 *   2. a pre-flight provider check (503 with the readable reason when the
 *      reconstruction worker is not configured — never a silent queue);
 *   3. the reference stored tenant-scoped under
 *      {videoId}/whiteboard/reconstruction/{candidateId}/source;
 *   4. ONE additive job kind on the EXISTING lease queue — the web process
 *      never touches inference (master prompt §3.7/§3.8); the request
 *      options ride MULTIPART FIELDS (a consumed multipart body hides
 *      every req.json() read — the options law);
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
      { error: "Send the reference image as multipart/form-data with a 'file' field (or a stored storyboard scene in the 'scene' field)" },
      { status: 400 }
    );
  const form = await req.formData().catch(() => null);

  // THE SOURCE — exactly one of: a local reference upload ('file') or the
  // video's OWN stored storyboard image ('scene', the explicit
  // storyboard-image → drawable-asset workflow). Mutual exclusion is the
  // law: one request names one source.
  const file = form?.get("file");
  const sceneField = form?.get("scene");
  const hasFile = file instanceof File && file.size > 0;
  const sceneRaw = typeof sceneField === "string" ? sceneField.trim() : "";
  if (hasFile && sceneRaw)
    return NextResponse.json(
      { error: "Send exactly one source — a 'file' upload or a 'scene' index, never both" },
      { status: 400 }
    );
  if (!hasFile && !sceneRaw)
    return NextResponse.json(
      { error: "Attach a PNG, JPEG or WebP reference image in the 'file' field, or name a stored storyboard scene in the 'scene' field" },
      { status: 400 }
    );

  let raw: Buffer;
  if (hasFile) {
    if (file.size > WB_RASTER_MAX_BYTES)
      return NextResponse.json(
        { error: `Reference is ${Math.round(file.size / 1024 / 1024)} MB — the limit is ${WB_RASTER_MAX_BYTES / 1024 / 1024} MB` },
        { status: 400 }
      );
    raw = Buffer.from(await file.arrayBuffer());
  } else {
    // The scene path: the video's own storyboard parsing + storage seams.
    // A scene that does not exist, or exists without stored art, refuses
    // readably — nothing is synthesized, nothing is silently re-generated.
    const sceneIndex = Number(sceneRaw);
    if (!Number.isInteger(sceneIndex) || sceneIndex < 1)
      return NextResponse.json({ error: "the 'scene' field must be a positive integer scene index" }, { status: 400 });
    const scenes = parseScenes(video.scenes);
    if (!scenes.some((s) => s.index === sceneIndex))
      return NextResponse.json(
        { error: `Scene ${sceneIndex} is not part of this video's storyboard` },
        { status: 400 }
      );
    const stored = await readSceneImage(id, sceneIndex);
    if (!stored)
      return NextResponse.json(
        { error: `Scene ${sceneIndex} has no stored storyboard image — generate or upload one first, then rebuild it` },
        { status: 404 }
      );
    raw = stored;
  }

  // The SAME walls on the ACTUAL bytes, whichever door they came through
  // (a stored scene image is sniffed, never trusted by naming convention).
  if (raw.length > WB_RASTER_MAX_BYTES)
    return NextResponse.json(
      { error: `Reference is ${Math.round(raw.length / 1024 / 1024)} MB — the limit is ${WB_RASTER_MAX_BYTES / 1024 / 1024} MB` },
      { status: 400 }
    );
  const sniff = sniffRasterImage(raw);
  if (!sniff)
    return NextResponse.json({ error: "not a PNG, JPEG or WebP image (the magic bytes say so)" }, { status: 400 });
  if (sniff.width > WB_RASTER_DIMENSION_MAX || sniff.height > WB_RASTER_DIMENSION_MAX)
    return NextResponse.json(
      { error: `the image is ${sniff.width}×${sniff.height}px — the ceiling is ${WB_RASTER_DIMENSION_MAX}px on an axis` },
      { status: 400 }
    );

  // THE OPTIONS — multipart fields. The old route read them with req.json()
  // AFTER formData() had consumed the body, so every request silently rode
  // the defaults; the fields are the only body that exists here.
  let temperature: number | undefined;
  let maxTokens: number | undefined;
  let modelRevision: string | undefined;
  try {
    const readBounded = (name: string, min: number, max: number): number | undefined => {
      const v = form?.get(name);
      if (v === null) return undefined;
      if (typeof v !== "string" || !v.trim()) return undefined;
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number`);
      if (n < min || n > max) throw new Error(`${name} must be between ${min} and ${max}`);
      return n;
    };
    temperature = readBounded("temperature", 0, 2);
    const tokens = readBounded("maxTokens", 1, 65536);
    if (tokens !== undefined) maxTokens = Math.round(tokens);
    const rev = form?.get("modelRevision");
    if (rev !== null) {
      if (typeof rev !== "string" || !rev.trim()) throw new Error("modelRevision must be a non-empty string");
      modelRevision = rev.trim();
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "invalid reconstruction options" },
      { status: 400 }
    );
  }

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
  // Publish discovery before making the job claimable. A fast worker used
  // to patch an absent index, or its write raced the route's queued entry.
  try {
    await upsertCandidateIndexEntry(id, {
      candidateId,
      status: "queued",
      createdAt: new Date().toISOString(),
      requestedBy: auth.ctx.userId,
      sourceMime: mime,
    });
  } catch (err) {
    await remove(paths.source).catch(() => undefined);
    if (err instanceof StorageQuotaError)
      return NextResponse.json({ error: err.message }, { status: 413 });
    throw err;
  }

  const accepted = await startJob(id, "reconstruction", () => runReconstructionJob(id, payload), {
    payload,
    idempotencyKey: `recon:${id}:${candidateId}`,
  });
  if (!accepted) {
    // A same-video job already owns the lane. Do not leave a fake queued
    // candidate or charge storage for a request that never ran.
    await removeCandidateIndexEntry(id, candidateId);
    await remove(paths.source);
    return NextResponse.json({ accepted: false, error: "A reconstruction job is already queued or running for this video" }, { status: 409 });
  }
  return NextResponse.json(
    { accepted: true, candidateId, status: "queued" },
    { status: 202 }
  );
}
