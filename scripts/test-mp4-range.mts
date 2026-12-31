#!/usr/bin/env node
// test-mp4-range.mts — the mp4 delivery route's HTTP Range battery
// (Phase 0 reconciliation R-9, 2026-12-08).
//
// Until now the route's Range behaviour had NO direct automated test — the
// register called it out and this battery pins it, BYTE-EXACTLY, against the
// REAL route handler in-process (the same pattern the webhook battery uses):
// auth via a minted Bearer API token, a real Video row in the caller's org,
// a real fixture file in a scratch UPLOAD_ROOT.
//
// Pins:
//   1. THE 200 LAW      — no Range header: the whole representation, exact
//                         Content-Length, Accept-Ranges advertised.
//   2. THE 206 WINDOW   — `bytes=a-b` answers exactly fixture[a..b]
//                         (inclusive), Content-Range a-b/total, exact
//                         Content-Length.
//   3. THE OPEN FORM    — `bytes=a-` answers [a, total-1].
//   4. THE CLAMP LAW    — an end beyond the representation is clamped to
//                         total-1 (never a longer Content-Length than the
//                         window, never bytes past the file).
//   5. THE SUFFIX LAW   — `bytes=-N` is the FINAL N bytes (RFC 7233). The
//                         battery caught the old code answering the FIRST N
//                         bytes; the route now implements the RFC form.
//   6. THE 416 LAWS     — a start at/after total and an inverted window
//                         answer 416 with `bytes */total`.
//   7. THE FALLBACK LAW — a malformed Range VALUE (no byte spec) degrades to
//                         the full 200 (the route never 500s on garbage).
//   8. THE AUTH WALL    — no credential → 401, before any media lookup.
//   9. THE TENANT WALL  — a foreign video id → 404 (scoped lookup first).
//
// Multi-range headers (`bytes=0-1,5-6`) are a DOCUMENTED degradation: the
// regex serves the first range as a single 206 rather than multipart
// byteranges — acceptable for the browser mp4 seek use-case this route
// serves; multipart is not implemented and must not silently appear.
//
// Run: npm run test:mp4-range   (needs the local SQLite DB + a scratch dir)

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";

const _root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// Environment BEFORE any src import: storage.ts reads IBISMUH_STUDIO_UPLOAD_ROOT
// into a module-level constant, and requireUser verifies tokens against the
// auth secret the process carries.
const SECRET = crypto.randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET = SECRET;
const UPLOAD_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "mp4-range-uploads-"));
process.env.IBISMUH_STUDIO_UPLOAD_ROOT = UPLOAD_ROOT;

let passed = 0;
let failed = 0;
const failures: string[] = [];
const eq = (a: unknown, b: unknown, msg: string) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? "✓" : "✗"} ${msg}${ok ? "" : ` — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`}`);
  if (ok) passed++; else { failed++; failures.push(msg); }
};
const ok = (a: unknown, msg: string) => {
  const good = Boolean(a);
  console.log(`${good ? "✓" : "✗"} ${msg}`);
  if (good) passed++; else { failed++; failures.push(msg); }
};

// The fixture: 1057 bytes (deliberately non-round — off-by-one laws surface),
// a deterministic byte pattern no all-zero file could satisfy.
const TOTAL = 1024 + 33;
const FIXTURE = new Uint8Array(TOTAL);
for (let i = 0; i < TOTAL; i++) FIXTURE[i] = (i * 31 + 7) % 256;

const { createPrisma } = await import("../src/lib/ibismuh/prisma-factory.mjs");
const db = createPrisma();
const { signToken } = await import("../src/lib/ibismuh/auth-token");
const { GET } = await import("../src/app/api/videos/[id]/mp4/route");

const MARK = `mp4r${crypto.randomBytes(3).toString("hex")}`;
const CREATED: { org?: string; user?: string; video?: string; token?: string } = {};

// --- fixtures: org + owner + API token + video + the artifact on disk -------
const org = await db.organization.create({ data: { name: `mp4-range ${MARK}`, slug: `${MARK}-org` } });
CREATED.org = org.id;
const user = await db.user.create({ data: { email: `${MARK}@t.test`, passwordHash: `pbkdf2$1$s$${MARK}`, name: "R-9 fixture" } });
CREATED.user = user.id;
await db.membership.create({ data: { userId: user.id, organizationId: org.id, role: "owner" } });
const tokenRow = await db.apiToken.create({
  data: { userId: user.id, organizationId: org.id, jti: `${MARK}-${crypto.randomBytes(6).toString("hex")}`, name: "R-9 battery", expiresAt: new Date(Date.now() + 3600_000) },
});
CREATED.token = tokenRow.id;
const bearer = await signToken({ s: "api", exp: Math.floor(Date.now() / 1000) + 3600, jti: tokenRow.jti, uid: user.id }, SECRET);
ok(bearer, "a test API token minted against the fresh auth secret");

const video = await db.video.create({
  data: { id: `vid_${MARK}`, organizationId: org.id, topic: "R-9 range fixture", niche: "test", status: "ready" },
});
CREATED.video = video.id;
const artifactDir = path.join(UPLOAD_ROOT, video.id);
fs.mkdirSync(artifactDir, { recursive: true });
fs.writeFileSync(path.join(artifactDir, "final.mp4"), FIXTURE);

// --- request plumbing --------------------------------------------------------
function reqFor(id: string, headers: Record<string, string>): NextRequest {
  return new NextRequest(new URL(`http://localhost/api/videos/${id}/mp4`), {
    method: "GET",
    headers: new Headers({ authorization: `Bearer ${bearer}`, ...headers }),
  });
}

async function callRange(id: string, headers: Record<string, string> = {}) {
  const res = await GET(reqFor(id, headers), { params: Promise.resolve({ id }) });
  const body = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, body, headers: res.headers };
}

const bytesEqual = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

try {
  // 1 + 8 + 9 — the walls
  const anon = await GET(new NextRequest(new URL(`http://localhost/api/videos/${video.id}/mp4`), { method: "GET" }), { params: Promise.resolve({ id: video.id }) });
  eq(anon.status, 401, "no credential → 401 before any media lookup");

  const foreign = await callRange(`vid_${MARK}_nobody`);
  eq(foreign.status, 404, "a foreign video id → 404 (scoped lookup first)");

  // 1 — the 200 law
  const full = await callRange(video.id);
  eq(full.status, 200, "no Range header → 200");
  eq(full.headers.get("content-length"), String(TOTAL), "200 carries the exact total Content-Length");
  eq(full.headers.get("accept-ranges"), "bytes", "Accept-Ranges advertised");
  ok(bytesEqual(full.body, FIXTURE), "200 body is the whole fixture, byte-exact");

  // 2 — the 206 window
  const win = await callRange(video.id, { range: "bytes=100-199" });
  eq(win.status, 206, "bytes=100-199 → 206 Partial Content");
  eq(win.headers.get("content-range"), `bytes 100-199/${TOTAL}`, "Content-Range names the served window");
  eq(win.headers.get("content-length"), "100", "Content-Length equals the window size");
  ok(bytesEqual(win.body, FIXTURE.subarray(100, 200)), "206 body is fixture[100..199], byte-exact");

  // 3 — the open form
  const open = await callRange(video.id, { range: `bytes=500-` });
  eq(open.status, 206, "bytes=500- → 206");
  eq(open.headers.get("content-range"), `bytes 500-${TOTAL - 1}/${TOTAL}`, "open form runs to the last byte");
  ok(bytesEqual(open.body, FIXTURE.subarray(500)), "open-form body matches from byte 500 to the end");

  // 4 — the clamp law
  const clamp = await callRange(video.id, { range: `bytes=100-999999` });
  eq(clamp.status, 206, "an oversized end is still 206");
  eq(clamp.headers.get("content-range"), `bytes 100-${TOTAL - 1}/${TOTAL}`, "the end is clamped to total-1");
  eq(clamp.headers.get("content-length"), String(TOTAL - 100), "Content-Length reflects the clamp");
  ok(bytesEqual(clamp.body, FIXTURE.subarray(100)), "clamped body never runs past the file");

  // 5 — the suffix law (RFC 7233: the FINAL N bytes)
  const suffix = await callRange(video.id, { range: "bytes=-100" });
  eq(suffix.status, 206, "bytes=-100 (suffix form) → 206");
  eq(suffix.headers.get("content-range"), `bytes ${TOTAL - 100}-${TOTAL - 1}/${TOTAL}`, "the suffix names the FINAL window");
  ok(bytesEqual(suffix.body, FIXTURE.subarray(TOTAL - 100)), "suffix body is the LAST 100 bytes, byte-exact");

  // 6 — the 416 laws
  const beyond = await callRange(video.id, { range: `bytes=${TOTAL}-` });
  eq(beyond.status, 416, "a start at total → 416");
  eq(beyond.headers.get("content-range"), `bytes */${TOTAL}`, "416 advertises the true total");
  const inverted = await callRange(video.id, { range: "bytes=500-100" });
  eq(inverted.status, 416, "an inverted window → 416");

  // 7 — the fallback law
  const garbage = await callRange(video.id, { range: "bytes=abc" });
  eq(garbage.status, 200, "a malformed byte spec degrades to the full 200 (never a 500)");
} finally {
  // Cleanup: rows first (FK children), then the scratch tree.
  if (CREATED.video) await db.video.deleteMany({ where: { id: CREATED.video } });
  if (CREATED.token) await db.apiToken.deleteMany({ where: { id: CREATED.token } });
  if (CREATED.user) await db.membership.deleteMany({ where: { userId: CREATED.user } });
  if (CREATED.user) await db.user.deleteMany({ where: { id: CREATED.user } });
  if (CREATED.org) await db.organization.deleteMany({ where: { id: CREATED.org } });
  fs.rmSync(UPLOAD_ROOT, { recursive: true, force: true });
}

console.log(`\nmp4 range battery: ${passed} passed, ${failed} failed`);
if (failures.length) {
  for (const f of failures) console.error(`  FAILED: ${f}`);
  process.exit(1);
}
