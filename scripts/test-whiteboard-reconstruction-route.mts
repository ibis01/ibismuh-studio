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
import { POST as reconPOST } from "../src/app/api/videos/[id]/whiteboard/asset/reconstruct/route";
import { GET as listGET } from "../src/app/api/videos/[id]/whiteboard/reconstruction/route";
import { GET as candGET, POST as candPOST, PATCH as candPATCH } from "../src/app/api/videos/[id]/whiteboard/reconstruction/[candidateId]/route";
import { PUT as wbPUT } from "../src/app/api/videos/[id]/whiteboard/route";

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

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M2 — the reconstruction route battery (real handlers, real queue, local worker fixture)");

  // The LOCAL WORKER FIXTURE — the Phase-7 HTTP contract, served in-process.
  // This is the ONLY stand-in: everything on OUR side of the boundary is the
  // production code path.
  const worker = http.createServer((req, res) => {
    let _payload = ""; // the body is consumed (flow control) but unused — the fixture answers from its own model output
    req.on("data", (c: Buffer) => { _payload += c.toString("utf8"); });
    req.on("end", () => {
      if (req.url?.startsWith("/v1/reconstruct") && req.method === "POST") {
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
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The reconstruction route probe's scene." }]),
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
    const accepted = await reconPOST(multipartReq(`/api/videos/${video.id}/whiteboard/asset/reconstruct`, makeRefForm(png, "ref.png", "image/png"), cookie), { params: Promise.resolve({ id: video.id }) });
    const acceptedBody = (await accepted.json()) as { accepted?: boolean; candidateId?: string; status?: string };
    ok(accepted.status === 202, "POST with a PNG reference accepts 202");
    ok(acceptedBody.accepted === true && typeof acceptedBody.candidateId === "string" && acceptedBody.candidateId.startsWith("rc-"), "the response names the candidate id");
    const candidateId = acceptedBody.candidateId as string;

    const receiptBuf = await waitFor(
      () => get(reconstructionPaths(video.id, candidateId).receipt).catch(() => null),
      20000,
      "the pipeline receipt"
    );
    ok(receiptBuf !== null, "the job ran the full pipeline and stored the receipt (queue → worker → wall → classify)");
    const receipt = receiptBuf ? (JSON.parse(receiptBuf.toString("utf8")) as { status?: string; provider?: { modelRevision?: string; implementation?: string }; admission?: { ok?: boolean; paths?: number } }) : null;
    ok(receipt?.status === "normalized", "the receipt stands normalized (awaiting author review)");
    ok(receipt?.provider?.implementation === "external-worker" && receipt.provider.modelRevision === "battery-rev-1", "the receipt records the worker's facts (implementation external-worker, revision battery-rev-1)");
    ok(receipt?.admission?.ok === true && (receipt?.admission?.paths ?? 0) >= 3, "the wall admitted the candidate (paths recorded)");

    // ---- 4. the list is the source of truth ----------------------------------
    const list = await listGET(jsonReq(`/api/videos/${video.id}/whiteboard/reconstruction`, "GET", undefined, cookie), { params: Promise.resolve({ id: video.id }) });
    const listBody = (await list.json()) as { candidates?: Array<{ candidateId: string; jobStatus: string; candidateStatus: string | null; summary: { modelRevision?: string } | null }> };
    ok(list.status === 200, "the list route reads 200");
    const row = listBody.candidates?.find((c) => c.candidateId === candidateId);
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
    const webpReceiptParsed = webpReceipt ? (JSON.parse(webpReceipt.toString("utf8")) as { input?: { sourceMime?: string } }) : null;
    ok(webpReceiptParsed?.input?.sourceMime === "image/webp", "the receipt records the WebP source mime");
  } finally {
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
