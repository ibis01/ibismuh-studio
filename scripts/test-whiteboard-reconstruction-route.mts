#!/usr/bin/env node
/**
 * WB-RECON M2 — the reconstruction ROUTE battery: real route handlers, the
 * REAL tenant guard, a REAL (scratch-row) SQLite database, the REAL
 * storage driver, the REAL lease queue (in-process closures), and the REAL
 * reconstruction job + pipeline — with a local HTTP server standing in for
 * the EXTERNAL inference worker (the worker is a deployment boundary, not
 * our code; the battery pins the lane against the Phase-7 HTTP contract).
 *
 *   node --import tsx scripts/test-whiteboard-reconstruction-route.mts
 *   (wired into `npm run check` beside test:draw-map-route)
 *
 * WHAT IS PROVEN (master prompt §9/§10/§16/§17):
 *   1. PROVIDER-ABSENT IS READABLE — POST without a configured endpoint
 *      refuses 503 with the fix named (never a silent queue).
 *   2. TRANSPORT WALLS — a junk body, a non-raster file and the format
 *      walls refuse with readable errors; nothing is stored.
 *   3. THE HAPPY PATH IS REAL — a PNG reference → 202 {candidateId} → the
 *      lease queue claims the job → the local worker fixture serves a
 *      model-shaped SVG → preprocess → census → normalize → THE WALL →
 *      classify → compile → receipt + candidate + manifest stored, index
 *      entry completed.
 *   4. THE LIST IS THE SOURCE OF TRUTH — GET /reconstruction discovers the
 *      candidate (newest first), merges the receipt's standing + manifest
 *      summary (the review panel's poll target).
 *   5. THE REVIEW SURFACE PREVIEWS THE WALL — the candidate detail carries
 *      previewSvg = the wall-admitted fragment (re-run at read time), and
 *      previewSvg NEVER contains pre-sanitization residue (the raw stored
 *      document is audit material, never rendered).
 *   6. ?part=source streams the reference bytes with the sniffed type.
 *   7. APPROVAL IS EXPLICIT + SINGLE-SHOT — approve → 201, the asset lands
 *      through saveVideoUpload with the reconstruction provenance block and
 *      appears in loadVideoLibrary; approve twice → 409.
 *   8. REJECT IS AN HONEST OUTCOME — the receipt records the decision; a
 *      rejected candidate refuses approval (409).
 *   9. TENANT ISOLATION — another tenant's session reads NOTHING (404).
 *  10. FORMAT IS A STORY-ONLY LANE — a non-story video refuses (400).
 *  11. WebP REFERENCES ARE ADMITTED (master prompt §6.1) — a WebP reference
 *      rides the same walls (magic-byte sniff names webp) end to end.
 */
import { NextRequest } from "next/server";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import sharp from "sharp";
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { createSignedToken, SESSION_COOKIE } from "../src/lib/ibismuh/auth-token";
import { get } from "../src/lib/ibismuh/storage";
import { reconstructionPaths } from "../src/lib/ibismuh/whiteboard/reconstruction/contract";
import { whiteboardAssetKey } from "../src/lib/ibismuh/whiteboard/asset-store";
import { listVideoUploads } from "../src/lib/ibismuh/whiteboard/asset-store";
import { loadVideoLibrary } from "../src/lib/ibismuh/whiteboard/asset-store";
import { whiteboardDrawMapKey } from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map-store";
import { withCtx } from "../src/lib/ibismuh/tenant";
import { readSceneImage } from "../src/lib/ibismuh/story";
import { POST as reconPOST } from "../src/app/api/videos/[id]/whiteboard/asset/reconstruct/route";
import { POST as sbUploadPOST } from "../src/app/api/videos/[id]/storyboard/upload/route";
import { GET as listGET } from "../src/app/api/videos/[id]/whiteboard/reconstruction/route";
import { GET as candGET, POST as candPOST, PATCH as candPATCH } from "../src/app/api/videos/[id]/whiteboard/reconstruction/[candidateId]/route";
import { PUT as wbPUT } from "../src/app/api/videos/[id]/whiteboard/route";
import { readCandidateIndex, upsertCandidateIndexEntry, patchCandidateIndexEntry, removeCandidateIndexEntry } from "../src/lib/ibismuh/whiteboard/reconstruction/index";

let passed = 0;
let failed = 0;
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

for (const line of (() => {
  try {
    return fs.readFileSync(path.join(process.cwd(), ".env"), "utf8").split("\n");
  } catch {
    return [];
  }
})()) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}

const jsonReq = (url: string, method: string, body?: unknown, cookie?: string): NextRequest =>
  new NextRequest(`http://probe.local${url}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

const multipartReq = (url: string, form: FormData, cookie: string): NextRequest =>
  new NextRequest(`http://probe.local${url}`, {
    method: "POST",
    headers: { cookie: `${SESSION_COOKIE}=${cookie}` },
    body: form,
  });

/** The model-shaped SVG the local worker serves (a realistic Unlimited-SVG
 *  output: strokes, a fill, inherited paint through a group, ASCII text —
 *  wall-admissible after normalization). */
const MODEL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <g id="frame" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round">
    <path id="roof" d="M 60 140 L 200 40 L 340 140"/>
    <path id="body" d="M 90 140 L 90 250 L 310 250 L 310 140"/>
  </g>
  <path id="door" d="M 170 250 L 170 180 L 230 180 L 230 250" fill="none" stroke="#457b9d" stroke-width="4"/>
  <path id="window" d="M 255 170 L 295 170 L 295 210 L 255 210 Z" fill="#a8dadc" stroke="none"/>
  <text id="label" x="150" y="285" font-family="sans-serif" font-size="20" fill="#1d3557">HOUSE</text>
</svg>`;

async function waitFor<T>(probe: () => Promise<T | null>, timeoutMs: number, what: string): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = await probe();
    if (hit !== null) return hit;
    await new Promise((r) => setTimeout(r, 150));
  }
  console.error(`  ✗ timeout waiting for ${what}`);
  return null;
}

// THE LIFECYCLE IDLE WAIT (CI-flake fix, 48612307748): the worker writes the
// candidate receipt BEFORE its finally clears the in-process running state,
// so a battery that fires the NEXT enqueue immediately after reading the
// receipt can honestly hit startJob's same-entity refusal (409) — a real
// lifecycle, not a bug. Every receipt wait below is followed by this wait:
// the video's reconstruction job row leaves "running" before the next POST.
async function waitForReconstructionIdle(videoId: string, rawDb: ReturnType<typeof createPrisma>, timeoutMs = 15000): Promise<void> {
  await waitFor(async () => {
    const job = await rawDb.job.findFirst({
      where: { entityId: videoId, kind: "reconstruction" },
      orderBy: { createdAt: "desc" },
    });
    return job && job.status !== "running" ? job.status : null;
  }, timeoutMs, "the reconstruction job to leave running");
}

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M2 — the reconstruction route battery (real handlers, real queue, local worker fixture)");

  // The LOCAL WORKER FIXTURE — the Phase-7 HTTP contract, served in-process.
  // This is the ONLY stand-in: everything on OUR side of the boundary is the
  // production code path.
  let releaseFixture: () => void = () => undefined;
  let fixtureGate: Promise<void> = Promise.resolve();
  const worker = http.createServer((req, res) => {
    let _payload = ""; // the body is consumed (flow control) but unused — the fixture answers from its own model output
    req.on("data", (c: Buffer) => { _payload += c.toString("utf8"); });
    req.on("end", async () => {
      if (req.url?.startsWith("/v1/reconstruct") && req.method === "POST") {
        await fixtureGate;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ svgText: MODEL_SVG, modelRevision: "battery-rev-1", tokenCount: 128, latencyMs: 5, peakVramMb: 5120 }));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "no such route" }));
    });
  });
  await new Promise<void>((r) => worker.listen(0, "127.0.0.1", r));
  const workerPort = (worker.address() as { port: number }).port;
  const realEndpoint = process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT;
  process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT = `http://127.0.0.1:${workerPort}`;

  const rawDb = createPrisma();
  const run = `wbr${Date.now().toString(36)}`;

  const org = await rawDb.organization.create({ data: { name: `WBR ${run}`, slug: `wbr-${run}` } });
  const user = await rawDb.user.create({
    data: { email: `wbr-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
  });
  await rawDb.membership.create({ data: { userId: user.id, organizationId: org.id, role: "owner" } });
  const session = await rawDb.session.create({
    data: { userId: user.id, organizationId: org.id, expiresAt: new Date(Date.now() + 3600_000) },
  });
  const org2 = await rawDb.organization.create({ data: { name: `WBR2 ${run}`, slug: `wbr2-${run}` } });
  const user2 = await rawDb.user.create({
    data: { email: `wbr2-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
  });
  await rawDb.membership.create({ data: { userId: user2.id, organizationId: org2.id, role: "owner" } });
  const session2 = await rawDb.session.create({
    data: { userId: user2.id, organizationId: org2.id, expiresAt: new Date(Date.now() + 3600_000) },
  });

  const secret = process.env.IBISMUH_STUDIO_AUTH_SECRET;
  if (!secret) throw new Error("IBISMUH_STUDIO_AUTH_SECRET must be set for this battery");
  const cookie = await createSignedToken("session", 3600, secret, { uid: user.id, jti: session.id });
  const cookie2 = await createSignedToken("session", 3600, secret, { uid: user2.id, jti: session2.id });
  if (!cookie || !cookie2) throw new Error("session token mint failed");

  const video = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "reconstruction route probe",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The reconstruction route probe's scene.", visual: "A single bold curve on white." }]),
    },
  });
  // The scene-WITHOUT-image fixture: the storyboard row exists, no art is
  // stored — the scene door must refuse it readably.
  const videoNoArt = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "reconstruction scene probe (no art)",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "Bare", narration: "No art stored yet.", visual: "Nothing stored." }]),
    },
  });
  const slidesVideo = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "slides probe",
      niche: "test",
      format: "slides",
      renderMode: "graphics",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "Not a story." }]),
    },
  });

  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#ffffff"/><path d="M 40 260 C 120 80 280 80 360 260" fill="none" stroke="#222" stroke-width="8"/></svg>`)).png().toBuffer();
  const webp = await sharp(png).webp().toBuffer();

  const makeRefForm = (bytes: Buffer, name: string, type: string): FormData => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
    return form;
  };

  try {
    // Concurrent directory writers must not lose a sibling or regress a
    // status. This uses scratch storage on the no-art video, not a fake index.
    await withCtx({ userId: user.id, organizationId: org.id, role: "owner" }, async () => {
      const a = { candidateId: "rc-index-race-a", status: "queued" as const, createdAt: new Date().toISOString(), sourceMime: "image/png" };
      const b = { ...a, candidateId: "rc-index-race-b" };
      await Promise.all([
        upsertCandidateIndexEntry(videoNoArt.id, a),
        upsertCandidateIndexEntry(videoNoArt.id, b),
        patchCandidateIndexEntry(videoNoArt.id, a.candidateId, { status: "completed" }),
      ]);
      const index = await readCandidateIndex(videoNoArt.id);
      ok(index.entries.length === 2 && index.entries.some((e) => e.candidateId === a.candidateId && e.status === "completed") &&
        index.entries.some((e) => e.candidateId === b.candidateId && e.status === "queued"), "concurrent index writers preserve both candidates and the terminal update");
      await removeCandidateIndexEntry(videoNoArt.id, a.candidateId);
      await removeCandidateIndexEntry(videoNoArt.id, b.candidateId);
    });

    // ---- 1. provider-absent is readable ------------------------------------
    delete process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT;
    const unconfigured = await reconPOST(
      multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref.png", "image/png"), cookie),
      { params: Promise.resolve({ id: video.id }) }
    );
    const unconfiguredBody = (await unconfigured.json()) as { error?: string };
    ok(unconfigured.status === 503, "POST without a configured endpoint refuses 503");
    ok(typeof unconfiguredBody.error === "string" && unconfiguredBody.error.includes("IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT"), "the 503 names the fix (the env var) readably");
    process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT = `http://127.0.0.1:${workerPort}`;

    // ---- 2. transport walls --------------------------------------------------
    const junk = await reconPOST(
      new NextRequest(`http://probe.local/api/videos/${video.id}/whiteboard/asset/reconstruct`, {
        method: "POST",
        headers: { cookie: `${SESSION_COOKIE}=${cookie}` },
      }),
      { params: Promise.resolve({ id: video.id }) }
    );
    ok(junk.status === 400, "a body without multipart/form-data refuses 400");

    const textForm = makeRefForm(Buffer.from("this is not an image"), "ref.txt", "text/plain");
    const badMagic = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, textForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(badMagic.status === 400, "a non-raster file refuses 400 (the magic bytes say so)");

    // ---- 10. format is a story-only lane ------------------------------------
    const slides = await reconPOST(multipartReq(`/api/videos/${slidesVideo.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref.png", "image/png"), cookie), { params: Promise.resolve({ id: slidesVideo.id }) });
    ok(slides.status === 400, "a non-story video refuses 400");

    // ---- 3. the happy path is REAL (PNG → 202 → queue → worker → candidate)
    fixtureGate = new Promise<void>((resolve) => { releaseFixture = resolve; });
    const accepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
    const acceptedBody = (await accepted.json()) as { accepted?: boolean; candidateId?: string; status?: string };
    ok(accepted.status === 202, "POST with a PNG reference accepts 202");
    ok(acceptedBody.accepted === true && typeof acceptedBody.candidateId === "string" && acceptedBody.candidateId.startsWith("rc-"), "the response names the candidate id");
    const candidateId = acceptedBody.candidateId as string;
    ok((await readCandidateIndex(video.id)).entries.some((entry) => entry.candidateId === candidateId),
      "202 returns only after its discoverable index entry is persisted");
    try {
      const duplicate = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "duplicate.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
      const duplicateBody = (await duplicate.json()) as { accepted?: boolean; candidateId?: string };
      ok(duplicate.status === 409 && duplicateBody.accepted === false && !duplicateBody.candidateId,
        "a second enqueue while the fixture is held refuses without fake candidate");
      const index = await readCandidateIndex(video.id);
      ok(index.entries.length === 1 && index.entries[0].candidateId === candidateId,
        "rejected enqueue leaves exactly the real candidate in the index");
    } finally {
      releaseFixture();
    }


    const receiptBuf = await waitFor(
      () => get(reconstructionPaths(video.id, candidateId).receipt).catch(() => null),
      20000,
      "the pipeline receipt"
    );
    await waitForReconstructionIdle(video.id, rawDb);
    ok(receiptBuf !== null, "the job ran the full pipeline and stored the receipt (queue → worker → wall → classify)");
    const receipt = receiptBuf ? (JSON.parse(receiptBuf.toString("utf8")) as { status?: string; provider?: { modelRevision?: string; implementation?: string }; admission?: { ok?: boolean; paths?: number } }) : null;
    ok(receipt?.status === "normalized", "the receipt stands normalized (awaiting author review)");
    ok(receipt?.provider?.implementation === "external-worker" && receipt.provider.modelRevision === "battery-rev-1", "the receipt records the worker's facts (implementation external-worker, revision battery-rev-1)");
    ok(receipt?.admission?.ok === true && (receipt?.admission?.paths ?? 0) >= 3, "the wall admitted the candidate (paths recorded)");

    // ---- 4. the list is the source of truth ----------------------------------
    // THE POLL LAW (CI-flake fix, 48670416485): the list route is fail-soft —
    // a transient storage read error degrades to an EMPTY index by design —
    // so a one-shot read can honestly miss a candidate that exists. The
    // battery polls (the same law as waitForReconstructionIdle) until the
    // candidate's row surfaces, then asserts ONCE on the settled list.
    let lastListStatus: number | null = null;
    const settled = await waitFor(async () => {
      const list = await listGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id }) }).catch(() => null);
      if (!list) return null;
      const listBody = (await list.json()) as { candidates?: Array<{ candidateId: string; jobStatus: string; candidateStatus: string | null; summary: { modelRevision?: string } | null }> };
      lastListStatus = list.status;
      const row = listBody.candidates?.find((c) => c.candidateId === candidateId) ?? null;
      return row ?? null; // keep polling until the candidate's row surfaces
    }, 8000, "the list row for the candidate");
    ok(settled !== null && lastListStatus === 200, "the list route reads 200");
    const row = settled;
    ok(Boolean(row), "the list discovers the candidate");
    ok(row?.jobStatus === "completed" && row.candidateStatus === "normalized", "the list merges job status (completed) with receipt standing (normalized)");
    ok(row?.summary?.modelRevision === "battery-rev-1", "the list carries the receipt summary (provider facts)");

    const otherList = await listGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction`, "GET", undefined, cookie2), { params: Promise.resolve({ id: video.id }) });
    ok(otherList.status === 404, "tenant isolation: another tenant's list reads 404");

    // ---- 5. the review surface previews THE WALL ------------------------------
    const detail = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const detailBody = (await detail.json()) as {
      receipt?: { status?: string };
      manifest?: Array<{ id: string; status: string; role: string }> | null;
      candidateSvg?: string | null;
      previewSvg?: string | null;
      previewViewBox?: { w: number; h: number } | null;
    };
    ok(detail.status === 200, "the candidate detail reads 200");
    ok(Array.isArray(detailBody.manifest) && detailBody.manifest.length >= 4, "the manifest rides the detail (per-element statuses)");
    ok(detailBody.manifest?.some((m) => m.status === "progressive-stroke") === true, "stroke elements carry the honest progressive-stroke status");
    ok(detailBody.manifest?.some((m) => m.status === "fill-reveal") === true, "fill elements carry the honest fill-reveal status");
    ok(typeof detailBody.previewSvg === "string" && detailBody.previewSvg.includes("<path"), "previewSvg is the wall-admitted fragment (the only renderable form)");
    ok(!detailBody.previewSvg?.includes("<svg"), "previewSvg is a FRAGMENT (no document root) — the panel wraps it");
    ok(typeof detailBody.candidateSvg === "string" && detailBody.candidateSvg.includes("<svg"), "the raw candidate document rides for audit (never rendered by the panel)");

    // ---- 6. ?part=source streams the reference --------------------------------
    const source = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}?part=source`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    ok(source.status === 200, "?part=source reads 200");
    ok((source.headers.get("content-type") ?? "").startsWith("image/png"), "?part=source names the sniffed content type");
    const sourceBytes = new Uint8Array(await source.arrayBuffer());
    ok(sourceBytes.length === png.length, "?part=source streams the reference bytes verbatim");

    // ---- 7. THE AUTHOR REVISION (§11, M7) — pins BEFORE approval: the
    //         edited revision is what approval compiles ------------------
    const manifestIds = (detailBody.manifest ?? []).map((m) => m.id as string);
    const hideId = manifestIds.find((mid) => mid.includes("window")) ?? manifestIds[0];
    const revise = await candPATCH(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "PATCH", { hidden: [hideId] }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const reviseBody = (await revise.json()) as { revision?: { hidden: string[]; reversed: string[] } | null; error?: string };
    ok(revise.status === 200 && reviseBody.revision?.hidden?.length === 1, "PATCH persists the author's hide as a revision");
    const revisedDetail = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const revisedBody = (await revisedDetail.json()) as { revision?: { hidden: string[] } | null; previewSvg?: string | null };
    ok(revisedBody.revision?.hidden?.[0] === hideId, "the revision rides the candidate detail");
    ok(typeof revisedBody.previewSvg === "string" && !revisedBody.previewSvg.includes(`id="${hideId}"`), "the hidden element LEFT the preview (the preview shows what approval will compile)");
    const ghostPatch = await candPATCH(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "PATCH", { hidden: ["never-existed"] }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    ok(ghostPatch.status === 422, "a ghost id refuses 422 (the manifest law is fail-closed)");
    const flipId = manifestIds.find((mid) => mid.includes("door")) ?? manifestIds[0];
    const flip = await candPATCH(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "PATCH", { hidden: [hideId], reversed: [flipId] }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const flipBody = (await flip.json()) as { revision?: { reversed: string[] } | null };
    ok(flip.status === 200 && flipBody.revision?.reversed?.[0] === flipId, "the direction flip persists in the revision");

    // ---- 8. approval is explicit + single-shot (compiling the EDITED
    //         revision — the hidden element is absent from the approved
    //         asset's fragment, the flipped stroke lands reversed) --------
    const approve = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const approveBody = (await approve.json()) as { status?: string; assetId?: string; paths?: number };
    ok(approve.status === 201 && approveBody.status === "approved" && typeof approveBody.assetId === "string", "the EDITED candidate approves (the revision compiles)");
    const uploads = await listVideoUploads(video.id);
    const uploadRow = uploads.find((u) => u.assetId === approveBody.assetId);
    ok(Boolean(uploadRow), "the approved asset is in the upload manifest");
    ok(uploadRow?.traced?.reconstruction?.candidateId === candidateId && uploadRow.traced.reconstruction.provider === "unlimited-svg", "the upload row carries the reconstruction provenance block");
    ok(uploadRow?.traced?.reconstruction?.revision?.hidden?.[0] === hideId, "the provenance chain records the author's revision");
    const revisedAssetObj = uploadRow ? await get(whiteboardAssetKey(video.id, uploadRow.assetId)).catch(() => null) : null;
    ok(revisedAssetObj !== null && !revisedAssetObj.toString("utf8").includes(`id="${hideId}"`), "the hidden element LEFT the compiled fragment (deletion-only revision surgery)");
    const revisedMapRaw = uploadRow ? await get(whiteboardDrawMapKey(video.id, uploadRow.assetId)).catch(() => null) : null;
    const revisedMap = revisedMapRaw ? (JSON.parse(revisedMapRaw.toString("utf8")) as { strokes?: Array<{ id: string; reversed?: boolean }> }) : null;
    ok(revisedMap?.strokes?.some((s) => s.id === flipId && s.reversed === true) === true, "the flipped stroke lands REVERSED in the initial draw map");
    const patchApproved = await candPATCH(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "PATCH", { hidden: [] }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    ok(patchApproved.status === 409, "an approved candidate refuses further revisions (409 — the asset's draw map is the editing surface now)");
    const library = await withCtx({ userId: user.id, organizationId: org.id, role: "owner" }, () => loadVideoLibrary(video.id));
    ok(library.uploadedAssets.has(approveBody.assetId as string), "the approved asset loads through loadVideoLibrary (one asset universe)");

    const approveAgain = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    ok(approveAgain.status === 409, "approve twice refuses 409");

    // ---- M3: the approved asset PLACES through the REAL validated PUT +
    //         the engine SCHEDULES it (pen-group/draw-order preserved) -----
    const approvedAssetId = approveBody.assetId as string;
    const libraryForValidation = await withCtx({ userId: user.id, organizationId: org.id, role: "owner" }, () => loadVideoLibrary(video.id));
    const docProject = {
      title: "recon placement",
      width: 1920,
      height: 1080,
      fps: 24,
      hand: { style: "marker", scale: 1 },
      scenes: [
        {
          id: "sc-1",
          narration: "the reconstructed asset places through the validated save path",
          background: "#ffffff" as const,
          placements: [
            { assetId: approvedAssetId, placement: { x: 480, y: 270, scale: 1, rotateDeg: 0 } },
          ],
          animations: [],
        },
      ],
    };
    const put = await wbPUT(jsonReq(`/api/videos/${video.id}/whiteboard`, "PUT", { project: docProject, rev: 0 }, cookie), { params: Promise.resolve({ id: video.id }) });
    const putBody = (await put.json()) as { project?: { scenes?: Array<{ placements?: Array<{ assetId: string }> }> }; errors?: string[] };
    ok(put.status === 200, "the doc placing the approved asset saves through the validated PUT (the engine validator judges it against the merged library)");
    if (put.status !== 200) console.error("    PUT errors:", putBody.errors);
    ok(putBody.project?.scenes?.[0]?.placements?.[0]?.assetId === approvedAssetId, "the saved doc carries the placement (stable placement identity, legacy-compatible key)");

    // The ENGINE schedules it: drawOrder/penGroups compiled at approval ride
    // the schedule — the fill law emits draw_path events for the compiled
    // paths in the asset's draw order.
    const { buildGeometry, scheduleScene } = await import("../src/lib/ibismuh/whiteboard/timing");
    const { extractAsset } = await import("../src/lib/ibismuh/whiteboard/assets");
    const approvedAsset = libraryForValidation.uploadedAssets.get(approvedAssetId);
    ok(Boolean(approvedAsset), "the approved asset's compiled fragment is loadable for scheduling");
    const scheduledScene = putBody.project?.scenes?.[0];
    if (approvedAsset && scheduledScene) {
      const ex = extractAsset(approvedAsset);
      const geo = buildGeometry([{ id: approvedAsset.id, paths: ex.paths }]);
      const scheduled = scheduleScene(scheduledScene as never, 6000, geo);
      const drawEvents = scheduled.filter((e) => e.type === "draw_path" && e.assetId === approvedAssetId);
      ok(drawEvents.length > 0, "scheduleScene emits draw_path events for the placed reconstructed asset (fill law, no hand-authored timing needed)");
      const orderIds = (approvedAsset.drawOrder ?? []);
      ok(orderIds.length > 0 && drawEvents.every((e) => orderIds.includes(e.type === "draw_path" ? e.pathId : "")), "every scheduled path rides the compiled drawOrder (pen-group/draw-order preservation)");
    }

    // ---- 10. reject is an honest outcome ---------------------------------------
    const accepted2 = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref2.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
    const accepted2Body = (await accepted2.json()) as { candidateId?: string };
    const candidate2 = accepted2Body.candidateId as string;
    await waitFor(() => get(reconstructionPaths(video.id, candidate2).receipt).catch(() => null), 20000, "the second receipt");
    await waitForReconstructionIdle(video.id, rawDb);
    const reject = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate2}`, "POST", { action: "reject", note: "wrong style" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate2 }) });
    const rejectBody = (await reject.json()) as { status?: string };
    ok(reject.status === 200 && rejectBody.status === "rejected", "reject records the decision");
    const rejectDetail = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate2}`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate2 }) });
    const rejectDetailBody = (await rejectDetail.json()) as { receipt?: { status?: string; rejected?: { reason?: string } } };
    ok(rejectDetailBody.receipt?.status === "rejected" && (rejectDetailBody.receipt?.rejected?.reason ?? "").includes("wrong style"), "the receipt carries the rejection + the author's note");
    const approveRejected = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate2}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate2 }) });
    ok(approveRejected.status === 409, "a rejected candidate refuses approval (409)");

    // ---- 11. WebP references ride the same walls ------------------------------
    const webpAccepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(webp, "ref3.webp", "image/webp"), cookie), { params: Promise.resolve({ id: video.id }) });
    const webpBody = (await webpAccepted.json()) as { candidateId?: string; accepted?: boolean };
    ok(webpAccepted.status === 202 && webpBody.accepted === true, "a WebP reference is admitted (master prompt §6.1)");
    const webpCandidate = webpBody.candidateId as string;
    const webpReceipt = await waitFor(
      () => get(reconstructionPaths(video.id, webpCandidate).receipt).catch(() => null),
      20000,
      "the WebP receipt"
    );
    ok(webpReceipt !== null, "the WebP candidate runs the same pipeline end to end");
    const webpReceiptParsed = webpReceipt ? (JSON.parse(webpReceipt.toString("utf8")) as { input?: { sourceMime?: string }; manifest?: { sequenceVersion?: string } }) : null;
    ok(webpReceiptParsed?.input?.sourceMime === "image/webp", "the receipt records the WebP source mime");
    ok(typeof webpReceiptParsed?.manifest?.sequenceVersion === "string" && webpReceiptParsed.manifest.sequenceVersion.length > 0, "the receipt names the §8 sequencing version (the review surface's fact)");
    const webpSource = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${webpCandidate}?part=source`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId: webpCandidate }) });
    ok((webpSource.headers.get("content-type") ?? "") === "image/webp", "the WebP source preview streams as image/webp (never a PNG lie)");
    const webpSourceBytes = new Uint8Array(await webpSource.arrayBuffer());
    ok(webpSourceBytes.length === webp.length, "the WebP source preview streams the stored bytes verbatim");

    // ---- 12. THE STORYBOARD-SCENE SOURCE (the explicit scene → drawable
    //         asset workflow; the ordinary upload NEVER starts it) --------
    // The ordinary upload first (the REAL storyboard seam), snapshotting
    // the candidate index around it: an upload is a repaint, never a
    // reconstruction enqueue.
    const indexBeforeUpload = await readCandidateIndex(video.id);
    const scenePng = await sharp(
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#ffffff"/><circle cx="200" cy="150" r="80" fill="none" stroke="#1d3557" stroke-width="10"/><path d="M 60 40 L 340 40" fill="none" stroke="#e63946" stroke-width="8"/></svg>`)
    ).png().toBuffer();
    const sbForm = new FormData();
    sbForm.append("scene", "1");
    sbForm.append("file", new Blob([new Uint8Array(scenePng)], { type: "image/png" }), "scene-art.png");
    const sbUpload = await sbUploadPOST(multipartReq(`/api/videos/${video.id}/storyboard/upload`, sbForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(sbUpload.status === 200, "the ordinary storyboard upload lands through the REAL upload seam");
    const indexAfterUpload = await readCandidateIndex(video.id);
    ok(indexAfterUpload.entries.length === indexBeforeUpload.entries.length, "the ordinary storyboard upload started NO reconstruction candidate (never silently triggers the lane)");

    // the scene door's refusals
    const bothForm = new FormData();
    bothForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref.png");
    bothForm.append("scene", "1");
    const both = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, bothForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(both.status === 400, "file AND scene together refuse 400 (one request names one source)");

    const ghostSceneForm = new FormData();
    ghostSceneForm.append("scene", "99");
    const ghostScene = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, ghostSceneForm, cookie), { params: Promise.resolve({ id: video.id }) });
    const ghostSceneBody = (await ghostScene.json()) as { error?: string };
    ok(ghostScene.status === 400 && (ghostSceneBody.error ?? "").includes("not part of this video's storyboard"), "a scene outside the storyboard refuses 400 with the readable reason");

    const junkSceneForm = new FormData();
    junkSceneForm.append("scene", "abc");
    const junkScene = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, junkSceneForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(junkScene.status === 400, "a non-integer scene field refuses 400");

    const bareSceneForm = new FormData();
    bareSceneForm.append("scene", "1");
    const bareScene = await reconPOST(multipartReq(`/api/videos/${videoNoArt.id}/whiteboard/asset/reconstruct`, bareSceneForm, cookie), { params: Promise.resolve({ id: videoNoArt.id }) });
    const bareSceneBody = (await bareScene.json()) as { error?: string };
    ok(bareScene.status === 404 && (bareSceneBody.error ?? "").includes("no stored storyboard image"), "a scene without stored art refuses 404 with the fix named");

    const sceneTenant = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, bareSceneForm, cookie2), { params: Promise.resolve({ id: video.id }) });
    ok(sceneTenant.status === 404, "tenant isolation holds on the scene door (another tenant reads 404)");

    // the valid scene run — the video's OWN stored art through the SAME
    // walls, the SAME pipeline, the SAME queue
    const sceneForm = new FormData();
    sceneForm.append("scene", "1");
    const sceneAccepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, sceneForm, cookie), { params: Promise.resolve({ id: video.id }) });
    const sceneAcceptedBody = (await sceneAccepted.json()) as { accepted?: boolean; candidateId?: string; error?: string };
    ok(sceneAccepted.status === 202 && sceneAcceptedBody.accepted === true, "the stored scene image is admitted for reconstruction (202)");
    const sceneCandidate = sceneAcceptedBody.candidateId as string;
    const sceneReceiptBuf = await waitFor(
      () => get(reconstructionPaths(video.id, sceneCandidate).receipt).catch(() => null),
      20000,
      "the scene-source receipt"
    );
    ok(sceneReceiptBuf !== null, "the scene-source candidate runs the same pipeline end to end");
    const sceneReceipt = sceneReceiptBuf ? (JSON.parse(sceneReceiptBuf.toString("utf8")) as { input?: { sourceMime?: string }; admission?: { ok?: boolean } }) : null;
    ok(sceneReceipt?.input?.sourceMime === "image/png", "the scene-source receipt records the sniffed source mime");
    ok(sceneReceipt?.admission?.ok === true, "the scene-source candidate passes the wall (same admission, no scene-side leniency)");
    const storedSceneArt = await readSceneImage(video.id, 1);
    const sceneSource = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${sceneCandidate}?part=source`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId: sceneCandidate }) });
    ok((sceneSource.headers.get("content-type") ?? "") === "image/png", "the scene-source preview streams as image/png");
    const sceneSourceBytes = new Uint8Array(await sceneSource.arrayBuffer());
    ok(storedSceneArt !== null && sceneSourceBytes.length === storedSceneArt.length, "the scene-source bytes are the STORED art bytes (read through the existing storage seam)");
    await waitForReconstructionIdle(video.id, rawDb);

    // ---- 13. THE OPTIONS RIDE MULTIPART FIELDS (a consumed multipart body
    //         hides every req.json() read — the old route never saw them) --
    const optsForm = new FormData();
    optsForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref-opts.png");
    optsForm.append("temperature", "0.7");
    optsForm.append("maxTokens", "1234");
    optsForm.append("modelRevision", "req-rev-1");
    const optsAccepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, optsForm, cookie), { params: Promise.resolve({ id: video.id }) });
    const optsAcceptedBody = (await optsAccepted.json()) as { candidateId?: string };
    ok(optsAccepted.status === 202, "multipart options ride the request (202)");
    const optsCandidate = optsAcceptedBody.candidateId as string;
    const optsJob = await rawDb.job.findFirst({
      where: { entityId: video.id, kind: "reconstruction" },
      orderBy: { createdAt: "desc" },
    });
    const optsPayload = optsJob?.payload ? (JSON.parse(optsJob.payload) as { options?: { temperature?: number; maxTokens?: number; modelRevision?: string }; candidateId?: string }) : null;
    ok(optsPayload?.candidateId === optsCandidate, "the queued job row is the options request");
    ok(optsPayload?.options?.temperature === 0.7, "the temperature reaches the ReconstructionJobPayload");
    ok(optsPayload?.options?.maxTokens === 1234, "the maxTokens reaches the ReconstructionJobPayload");
    ok(optsPayload?.options?.modelRevision === "req-rev-1", "the modelRevision reaches the ReconstructionJobPayload");
    const optsReceiptBuf = await waitFor(
      () => get(reconstructionPaths(video.id, optsCandidate).receipt).catch(() => null),
      20000,
      "the options receipt"
    );
    const optsReceipt = optsReceiptBuf ? (JSON.parse(optsReceiptBuf.toString("utf8")) as { provider?: { temperature?: number; maxTokens?: number; modelRevision?: string } }) : null;
    ok(optsReceipt?.provider?.temperature === 0.7 && optsReceipt?.provider?.maxTokens === 1234, "the receipt records the requested options (provider echo)");
    ok(optsReceipt?.provider?.modelRevision === "battery-rev-1", "the worker's reported revision wins the receipt (the requested one rode the payload)");

    // option walls: present-but-invalid refuses with the readable reason
    const hotForm = new FormData();
    hotForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref-hot.png");
    hotForm.append("temperature", "9");
    const hot = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, hotForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(hot.status === 400, "an out-of-range temperature refuses 400 (bounded)");
    const nanForm = new FormData();
    nanForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref-nan.png");
    nanForm.append("temperature", "abc");
    const nan = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, nanForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(nan.status === 400, "a non-finite temperature refuses 400");
    const zeroForm = new FormData();
    zeroForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref-zero.png");
    zeroForm.append("maxTokens", "0");
    const zero = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, zeroForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(zero.status === 400, "a maxTokens below the floor refuses 400");
    const emptyRevForm = new FormData();
    emptyRevForm.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "ref-emptyrev.png");
    emptyRevForm.append("modelRevision", "");
    const emptyRev = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, emptyRevForm, cookie), { params: Promise.resolve({ id: video.id }) });
    ok(emptyRev.status === 400, "an empty modelRevision refuses 400 (non-empty-string law)");

    // ---- 14. SOURCE PREVIEW MIME (jpeg — webp pinned in section 11) -----
    const jpeg = await sharp(png).jpeg().toBuffer();
    const jpegAccepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(jpeg, "ref4.jpg", "image/jpeg"), cookie), { params: Promise.resolve({ id: video.id }) });
    const jpegAcceptedBody = (await jpegAccepted.json()) as { candidateId?: string };
    const jpegCandidate = jpegAcceptedBody.candidateId as string;
    await waitFor(() => get(reconstructionPaths(video.id, jpegCandidate).receipt).catch(() => null), 20000, "the jpeg receipt");
    await waitForReconstructionIdle(video.id, rawDb);
    const jpegSource = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${jpegCandidate}?part=source`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId: jpegCandidate }) });
    ok((jpegSource.headers.get("content-type") ?? "") === "image/jpeg", "the JPEG source preview streams as image/jpeg");
    const jpegSourceBytes = new Uint8Array(await jpegSource.arrayBuffer());
    ok(jpegSourceBytes.length === jpeg.length, "the JPEG source preview streams the stored bytes verbatim");

    // ---- 15. THE DECISION IS CONCURRENCY-SAFE (the single-shot law holds
    //         under simultaneous requests — the per-candidate lock orders
    //         them; the loser re-reads and loses 409) -----------------------
    const accepted3 = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref5.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
    const candidate3 = ((await accepted3.json()) as { candidateId?: string }).candidateId as string;
    await waitFor(() => get(reconstructionPaths(video.id, candidate3).receipt).catch(() => null), 20000, "the third receipt");
    await waitForReconstructionIdle(video.id, rawDb);
    const [ap1, ap2] = await Promise.all([
      candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate3}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate3 }) }),
      candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate3}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate3 }) }),
    ]);
    const apStatuses = [ap1.status, ap2.status].sort();
    ok(apStatuses[0] === 201 && apStatuses[1] === 409, "concurrent double-approve: exactly one 201, the loser 409 (no double decision)");
    const reconUploads3 = (await listVideoUploads(video.id)).filter((u) => u.traced?.reconstruction?.candidateId === candidate3);
    ok(reconUploads3.length === 1, "exactly ONE upload row exists for the candidate (no duplicate library row)");

    const accepted4 = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref6.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
    const candidate4 = ((await accepted4.json()) as { candidateId?: string }).candidateId as string;
    await waitFor(() => get(reconstructionPaths(video.id, candidate4).receipt).catch(() => null), 20000, "the fourth receipt");
    await waitForReconstructionIdle(video.id, rawDb);
    const [apr, rej] = await Promise.all([
      candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate4}`, "POST", { action: "approve" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate4 }) }),
      candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate4}`, "POST", { action: "reject", note: "late reject" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate4 }) }),
    ]);
    const decisionStatuses = [apr.status, rej.status].sort();
    // WHICH decision wins is a scheduling fact, not a law: the two requests race
    // to the per-candidate decision lock and the runner's event-loop order
    // decides (this pin once asserted 'the approve wins (FIFO)' and flipped RED
    // in CI run 48423999705 when the reject reached the lock first). THE LAW IS
    // THE OUTCOME — one terminal decision, its provenance standing, no
    // duplicate row — read from the SERVER TRUTH: the receipt the detail GET
    // carries (its `status` field is the decision record the lock wrote; the
    // approve stamps status "approved", the reject stamps "rejected"). The
    // winner's OWN success status is action-specific (approve → 201, reject →
    // 200) and the loser always refuses 409. CI run 48473908100 caught the
    // previous form of this pin demanding the approve's 201 unconditionally —
    // exactly the reject-won-the-lock ordering it claimed not to care about.
    const decisionDetail = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate4}`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate4 }) });
    const decisionBody = (await decisionDetail.json()) as { receipt?: { status?: string }; approvedAssetId?: string | null };
    const receiptStatus = decisionBody.receipt?.status;
    ok(receiptStatus === "approved" || receiptStatus === "rejected", "the receipt names the terminal decision (the server truth the pins read — never the arrival order)");
    const winnerStatus = receiptStatus === "approved" ? 201 : 200;
    ok(decisionStatuses[0] === winnerStatus && decisionStatuses[1] === 409, `concurrent approve+reject: exactly ONE decision wins ${winnerStatus} (${receiptStatus} reached the lock first), the loser refuses 409 (a decision is terminal — the lock admits no second winner)`);
    const approveWon = receiptStatus === "approved";
    const oppositeAction = approveWon ? "reject" : "approve";
    const oppositeAfterDecision = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate4}`, "POST", { action: oppositeAction }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate4 }) });
    ok(oppositeAfterDecision.status === 409, `${oppositeAction}-after-${approveWon ? "approve" : "reject"} refuses 409 (the winner's provenance stands — terminal in BOTH directions)`);
    const reconUploads4 = (await listVideoUploads(video.id)).filter((u) => u.traced?.reconstruction?.candidateId === candidate4);
    ok(approveWon ? reconUploads4.length === 1 : reconUploads4.length === 0, approveWon
      ? "exactly ONE upload row exists for the candidate (the approval created no duplicate library row under the decision race)"
      : "ZERO upload rows exist for the candidate (the rejection created no library row — provenance never half-created)");
    const rejTwice = await candPOST(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidate2}`, "POST", { action: "reject" }, cookie), { params: Promise.resolve({ id: video.id, candidateId: candidate2 }) });
    ok(rejTwice.status === 409, "reject-twice refuses 409 (a decision is terminal in BOTH directions)");

    // ---- 16. THE REVIEW SURFACE NAMES THE SERVER FACTS -------------------
    const approvedDetail = await candGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction/${candidateId}`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id, candidateId }) });
    const approvedDetailBody = (await approvedDetail.json()) as { approvedAssetId?: string | null };
    ok(approvedDetailBody.approvedAssetId === approveBody.assetId, "the detail GET names the approved ASSET id (server truth — the panel never re-derives it)");
  } finally {
    releaseFixture();
    worker.close();
    if (realEndpoint === undefined) delete process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT;
    else process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT = realEndpoint;
  }

  console.log(`\nwhiteboard-reconstruction-route: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("battery failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
