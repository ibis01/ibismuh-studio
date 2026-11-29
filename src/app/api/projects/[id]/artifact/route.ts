import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { Readable } from "stream";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { materialize, presign } from "@/lib/ibismuh/storage";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET — the studio lane's artifact delivery (ADR 0002 D5).
 *
 * Streams the LIVE validated render artifact of a project's latest ready
 * job. Authorization rides the same boundary as every other project
 * mutation: requireUser + the org-scoped tenant client — a foreign project
 * id resolves to null here and answers 404, never a file.
 *
 * Storage stays private: under the s3 driver the route 302-redirects to a
 * 300-second presigned URL (the tenant check happens HERE, before the
 * redirect); under the local driver bytes stream from disk in bounded
 * chunks with HTTP Range support. No long-lived public URL is ever issued.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: this handler and nothing beyond it

  const { id } = await ctx.params;
  // Scoped lookup FIRST — media is only delivered after the row is proven
  // to belong to the caller's organization.
  const project = await db.studioProject.findUnique({ where: { id } });
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  // The LIVE artifact = the latest job that actually validated one (ADR 0002:
  // ready without a persisted, validated artifact no longer exists, but
  // pre-ADR rows stay forward-compatible by filtering on outputKey).
  const job = await db.renderJob.findFirst({
    where: { projectId: id, organizationId: auth.ctx.organizationId, state: "ready", outputKey: { not: null } },
    orderBy: { createdAt: "desc" },
  });
  const key = job?.outputKey ?? null;
  const bytes = job?.outputBytes ?? 0;
  if (!key || !(bytes > 0)) {
    return NextResponse.json(
      { error: "No validated render artifact yet — run the render and wait for the validating stage to complete" },
      { status: 404 },
    );
  }

  const fileName = `${project.title.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || "render"}.mp4`;
  const baseHeaders: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=300",
  };

  // s3 driver — hand the client a presigned URL; bytes flow CDN→client.
  const signed = await presign(key, 300);
  if (signed) {
    const download = req.nextUrl.searchParams.get("download") === "1";
    return NextResponse.redirect(
      download
        ? `${signed}${signed.includes("?") ? "&" : "?"}response-content-disposition=attachment%3B%20filename%3D%22${encodeURIComponent(fileName)}%22`
        : signed,
      302,
    );
  }

  // local driver — bounded-memory Range streaming from the storage layout.
  const filePath = await materialize(key); // == path under UPLOAD_ROOT locally
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Artifact file is missing from storage — re-run the render" }, { status: 410 });
  }
  const total = fs.statSync(filePath).size;

  /** Stream [start, end] from disk — the only allocation is the read buffer. */
  const streamRange = (start: number, end: number) =>
    Readable.toWeb(fs.createReadStream(filePath, { start, end })) as unknown as ReadableStream<Uint8Array>;

  // Range request → 206 Partial Content (lets the player seek smoothly)
  const range = req.headers.get("range");
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;

      if (start <= end && start < total) {
        return new NextResponse(streamRange(start, end), {
          status: 206,
          headers: {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(end - start + 1),
          },
        });
      }

      return new NextResponse(null, {
        status: 416,
        headers: { ...baseHeaders, "Content-Range": `bytes */${total}` },
      });
    }
  }

  const download = req.nextUrl.searchParams.get("download") === "1";
  return new NextResponse(streamRange(0, total - 1), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(total),
      ...(download ? { "Content-Disposition": `attachment; filename="${fileName}"` } : {}),
    },
  });
}
