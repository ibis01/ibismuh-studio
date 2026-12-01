// GET /api/review/media?t=<token>&c=<code>[&sheet=1] — the reviewer's
// opaque media stream (Phase C).
//
// Token-scoped: the code must belong to the token's session; the service
// resolves the file server-side (the storage key NEVER reaches the
// client — no filename, no URL, no aspect/commit/stage metadata beyond
// the bytes), enforces the stills-sheet unlock law (403 before the
// second completed watch) and re-verifies the manifest hash on every
// serve. Range streaming mirrors the artifact route's bounded-memory
// pattern so the player can seek.

import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { resolveReviewMedia } from "@/lib/ibismuh/review/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const token = req.nextUrl.searchParams.get("t");
  const code = req.nextUrl.searchParams.get("c");
  const sheet = req.nextUrl.searchParams.get("sheet") === "1";
  if (!token || !code) {
    return NextResponse.json(
      { error: "reviewer token and artifact code are required" },
      { status: 400 }
    );
  }
  try {
    const resolved = await resolveReviewMedia(token, code, sheet);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    }
    const { filePath, contentType } = resolved.ref;
    const total = fs.statSync(filePath).size;
    const baseHeaders: Record<string, string> = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      // No filename, no length hints beyond the bytes themselves — the
      // Content-Disposition is inline and anonymous by design.
      "Cache-Control": "private, no-store",
    };
    const streamRange = (start: number, end: number) =>
      Readable.toWeb(fs.createReadStream(filePath, { start, end })) as unknown as ReadableStream<Uint8Array>;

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
    return new NextResponse(streamRange(0, total - 1), {
      status: 200,
      headers: { ...baseHeaders, "Content-Length": String(total) },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "review media failed" },
      { status: 500 }
    );
  }
}
