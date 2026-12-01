// S188 — THE ONE MEDIA-DELIVERY LAW.
//
// Before this module, the correct delivery shape existed exactly once (the
// mp4 route) and the wrong shape (read the whole object into a Buffer,
// hand the browser one giant response) was copy-pasted across the media
// routes — the per-scene stock clip, the per-scene stock photo, the
// per-scene WAV, and the music preview. A full-buffer route defeats the
// storage design the moment a clip is large or several editors preview at
// once: one full copy of the bytes per concurrent viewer, no seeking, no
// early render.
//
// The law (extracted verbatim from the mp4 route's battle-tested block):
//   * s3 driver — the client is 302-redirected to a short-lived PRESIGNED
//     object URL; bytes flow CDN→client and never transit the app. The
//     tenant check happens in the route BEFORE this helper is called.
//   * local driver — bounded-memory byte-RANGE streaming: `Range` → 206
//     Partial Content + Content-Range, unsatisfiable → 416 with
//     `bytes */total`, plain GET → 200. `Accept-Ranges: bytes` is always
//     advertised. The only allocation is the read buffer.
//
// Routes call deliverMedia(storageKey) and keep their own 404 JSON (the
// helper returns null when the object is missing). Direct-fs callers that
// already hold a resolved path (not a storage key) use streamLocalPath.

import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { Readable } from "stream";
import { materialize, presign, stat } from "./storage";

export interface DeliverMediaOpts {
  contentType: string;
  /** Default "private, max-age=3600" — the media routes' standing semantics. */
  cacheControl?: string;
  /** When set, ?download=1 adds an attachment Content-Disposition (and the s3 redirect carries response-content-disposition). */
  fileName?: string;
  /** Presigned-URL lifetime under the s3 driver. Default 300s. */
  presignTtlSeconds?: number;
}

/**
 * Pure: parse a `Range` header against a known total.
 *   null            → no/ignorable range header → plain 200
 *   { start, end }  → inclusive byte range, verified satisfiable
 *   "invalid"       → syntactically a range but unsatisfiable → 416
 * Handles both the explicit form (bytes=0-49, bytes=50-) and the SUFFIX form
 * (bytes=-N = the LAST N bytes, RFC 9110 §14.1.1 — the pre-S188 mp4 block
 * parsed that as 0-N, a real seek-to-tail bug this law fixes once).
 * Exported for the offline suite — the 206/416 arithmetic must not drift.
 */
export function parseRangeHeader(
  range: string | null,
  total: number
): { start: number; end: number } | "invalid" | null {
  if (!range) return null;
  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!match) return null;
  if (!match[1] && match[2]) {
    // Suffix form: bytes=-N → the last N bytes.
    const suffix = Number(match[2]);
    if (suffix === 0 || total === 0) return "invalid";
    return { start: Math.max(0, total - suffix), end: total - 1 };
  }
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (start <= end && start < total) return { start, end };
  return "invalid";
}

function dispositionFor(fileName: string, download: boolean): Record<string, string> {
  return download
    ? { "Content-Disposition": `attachment; filename="${fileName.replace(/"/g, "")}"` }
    : {};
}

/**
 * The local-path core: 206/416/200 byte-range streaming of ONE file on disk.
 * Memory is constant per request regardless of file size or viewer count.
 */
export function streamLocalPath(
  req: NextRequest,
  filePath: string,
  total: number,
  opts: DeliverMediaOpts
): NextResponse {
  const baseHeaders: Record<string, string> = {
    "Content-Type": opts.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": opts.cacheControl ?? "private, max-age=3600",
  };
  const download = req.nextUrl.searchParams.get("download") === "1";

  /** Stream [start, end] inclusive — the only allocation is the read buffer. */
  const streamRange = (start: number, end: number) =>
    Readable.toWeb(
      fs.createReadStream(filePath, { start, end })
    ) as unknown as ReadableStream<Uint8Array>;

  const range = parseRangeHeader(req.headers.get("range"), total);
  if (range === "invalid") {
    return new NextResponse(null, {
      status: 416,
      headers: { ...baseHeaders, "Content-Range": `bytes */${total}` },
    });
  }
  if (range) {
    return new NextResponse(streamRange(range.start, range.end), {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${range.start}-${range.end}/${total}`,
        "Content-Length": String(range.end - range.start + 1),
        ...(opts.fileName ? dispositionFor(opts.fileName, download) : {}),
      },
    });
  }

  return new NextResponse(streamRange(0, total - 1), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(total),
      ...(opts.fileName ? dispositionFor(opts.fileName, download) : {}),
    },
  });
}

/**
 * Deliver ONE storage object by key under the house law: s3 → presigned 302,
 * local → byte-range streaming. Returns null when the object does not exist
 * (the caller owns its 404 JSON). The tenant check belongs to the CALLER —
 * media only reaches this function after the row is proven in-org.
 */
export async function deliverMedia(
  req: NextRequest,
  key: string,
  opts: DeliverMediaOpts
): Promise<NextResponse | null> {
  const st = await stat(key);
  if (!st) return null;

  const download = req.nextUrl.searchParams.get("download") === "1";
  const signed = await presign(key, opts.presignTtlSeconds ?? 300);
  if (signed) {
    const url = opts.fileName
      ? `${signed}${signed.includes("?") ? "&" : "?"}response-content-disposition=${encodeURIComponent(`inline; filename="${opts.fileName.replace(/"/g, "")}"`)}`
      : signed;
    return NextResponse.redirect(download ? url : signed, 302);
  }

  // Local driver — stream straight from the uploads layout.
  const filePath = await materialize(key);
  return streamLocalPath(req, filePath, st.size, opts);
}
