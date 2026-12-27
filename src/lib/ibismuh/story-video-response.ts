// Stock clip preview serves only the verified, SHA-pinned silent derivative.
// A single-range response supports native browser seeking; no multi-range,
// external redirects, public caching or raw storage URLs.
export function storyVideoResponse(bytes: Uint8Array, range: string | null): Response {
  const size = bytes.byteLength;
  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (range === null) return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Length": String(size) } });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const unsatisfiable = () => new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  if (!match || (!match[1] && !match[2]) || !size) return unsatisfiable();
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return unsatisfiable();
  return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` } });
}
