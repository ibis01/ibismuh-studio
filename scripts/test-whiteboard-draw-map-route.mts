#!/usr/bin/env node
/**
 * WB-PRODUCTIZATION D3 — the draw-map route battery: the path-authoring
 * engine's 17 pure pins (test-whiteboard-path-authoring.mts) plus THIS
 * battery's product-path pins — real route handlers, the REAL tenant
 * guard, a REAL (scratch-row) SQLite database and the REAL storage driver:
 *
 *   1. UPLOADS ONLY — a draw map on a non-upload id refuses (404); the
 *      built-in library stays frozen.
 *   2. TENANT ISOLATION — another tenant's session reads and writes
 *      NOTHING on this video's asset (404, the tenant-db scope law).
 *   3. THE PRISTINE IDENTITY — the first GET returns the identity map
 *      (document order), `initial: true`, no derived svg.
 *   4. THE AUTHORING ROUND-TRIP — a valid PUT (reorder + reverse + split
 *      + hide) persists; the returned derived SVG is byte-identical to a
 *      locally computed applyDrawMap of the same pristine + map (the
 *      preview ≡ export ONE-DERIVATION law, pinned over the wire).
 *   5. THE STORED MAP RETURNS — the GET after PUT carries `initial: false`
 *      and the same derived bytes.
 *   6. HIDDEN MEANS HIDDEN — a stroke the map hides does not appear in
 *      the derived fragment (the id is absent from the derived bytes).
 *   7. THE COVER LAW — a PUT that drops a fragment id refuses (400, the
 *      validator's errors verbatim); a PUT with a junk split boundary
 *      refuses too. Nothing is written on a refusal.
 *   8. CORRUPTION DEGRADES HONESTLY — a stored map that is not valid JSON
 *      reads as a 409 with the pristine identity offered, never a broken
 *      editor.
 *   9. THE SOURCE LAW — replacing the stored fragment under the same id
 *      invalidates the derived map: the next GET refuses with the honest
 *      error (the map no longer covers the stored fragment) and the
 *      pristine art loads.
 *  10. DELETE RESETS — the map object is removed (idempotent); the
 *      pristine identity returns; the FRAGMENT bytes stay untouched.
 *
 *   npm run test:draw-map-route
 *   node --import tsx scripts/test-whiteboard-draw-map-route.mts
 */

import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { createSignedToken, SESSION_COOKIE } from "../src/lib/ibismuh/auth-token";
import { put, get } from "../src/lib/ibismuh/storage";
import { deleteVideoUpload, saveVideoUpload } from "../src/lib/ibismuh/whiteboard/asset-store";
import { whiteboardDrawMapKey, readDrawMap } from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map-store";
import {
  applyDrawMap,
  commandCountsFor,
  drawMapFromPaths,
  type WhiteboardDrawMap,
} from "../src/lib/ibismuh/whiteboard/path-authoring/draw-map";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { withCtx } from "../src/lib/ibismuh/tenant";
import {
  GET as dmGET,
  PUT as dmPUT,
  DELETE as dmDELETE,
} from "../src/app/api/videos/[id]/whiteboard/asset/[assetId]/draw-map/route";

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

const rawDb = createPrisma();
const run = `wbm${Date.now().toString(36)}`;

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

function makeReq(url: string, method: string, body?: unknown, cookie?: string): NextRequest {
  return new NextRequest(`http://probe.local${url}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

// The fixture fragment: TWO strokes (so a hide is legal — the last
// drawable stroke stays) with enough commands for a split (C curves).
const PRISTINE_V1 = sanitizeSvg(
  [
    `<path id="st-line-a" d="M 10 20 C 30 16, 60 24, 90 20" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>`,
    `<path id="st-line-b" d="M 10 60 C 30 56, 50 70, 70 58 C 78 54, 84 56, 90 60" fill="none" stroke="#457b9d" stroke-width="4" stroke-linecap="round"/>`,
  ].join("\n")
);
// The REPLACEMENT fragment: the SAME two ids with different geometry PLUS
// a third stroke (the source law's re-upload — the stored map, which knows
// nothing of the third stroke, must STOP covering the fragment; the cover
// law is the ids+counts contract, and this fixture breaks it honestly).
const PRISTINE_V2 = sanitizeSvg(
  [
    `<path id="st-line-a" d="M 10 80 C 30 84, 60 76, 90 80" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>`,
    `<path id="st-line-b" d="M 10 30 C 30 34, 50 20, 70 32 C 78 36, 84 34, 90 30" fill="none" stroke="#457b9d" stroke-width="4" stroke-linecap="round"/>`,
    `<path id="st-line-c" d="M 10 90 C 40 86, 70 94, 90 90" fill="none" stroke="#2a9d8f" stroke-width="4" stroke-linecap="round"/>`,
  ].join("\n")
);

async function main(): Promise<void> {
  console.log("\n◆ WB-PRODUCTIZATION D3 — the draw-map route battery (real handlers)");

  const org = await rawDb.organization.create({ data: { name: `WBM ${run}`, slug: `wbm-${run}` } });
  const user = await rawDb.user.create({
    data: { email: `wbm-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
  });
  await rawDb.membership.create({ data: { userId: user.id, organizationId: org.id, role: "owner" } });
  const session = await rawDb.session.create({
    data: { userId: user.id, organizationId: org.id, expiresAt: new Date(Date.now() + 3600_000) },
  });
  const org2 = await rawDb.organization.create({ data: { name: `WBM2 ${run}`, slug: `wbm2-${run}` } });
  const user2 = await rawDb.user.create({
    data: { email: `wbm2-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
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
      topic: "draw map probe",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The draw map probe's scene." }]),
    },
  });

  // Seed the upload through the REAL store seam (the row + the object).
  const ASSET_ID = `probe-upload-${run}`;
  await withCtx({ userId: user.id, organizationId: org.id, role: "owner" }, async () => {
    await saveVideoUpload({ id: video.id, organizationId: org.id }, { id: ASSET_ID, viewBox: { w: 100, h: 100 }, tags: ["upload"], svg: PRISTINE_V1 }, user.id);
  });

  const ctx = { params: Promise.resolve({ id: video.id, assetId: ASSET_ID }) };
  const ghostCtx = { params: Promise.resolve({ id: video.id, assetId: "never-uploaded-ghost" }) };

  try {
    // ---- 1. uploads only ----------------------------------------------------
    const ghost = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/never-uploaded-ghost/draw-map`, "GET", undefined, cookie), ghostCtx);
    ok(ghost.status === 404, "a draw map on a non-upload id refuses (404 — the built-in library stays frozen)");

    // ---- 2. tenant isolation -------------------------------------------------
    const iso = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie2), ctx);
    ok(iso.status === 404, "another tenant's read refuses (404)");
    const isoPut = await dmPUT(
      makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "PUT", { map: drawMapFromPaths(ASSET_ID, [{ id: "st-line-a" }, { id: "st-line-b" }]) }, cookie2),
      ctx
    );
    ok(isoPut.status === 404, "another tenant's write refuses (404)");

    // ---- 3. the pristine identity ---------------------------------------------
    const first = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    const firstBody = (await first.json()) as { map?: WhiteboardDrawMap; initial?: boolean; pathIds?: string[]; commandCounts?: Record<string, number>; derivedSvg?: string };
    ok(first.status === 200 && firstBody.initial === true, "the first GET rides the pristine identity");
    ok((firstBody.pathIds ?? []).includes("st-line-a") && (firstBody.pathIds ?? []).includes("st-line-b"), "the path ids cover the fragment");
    ok(firstBody.derivedSvg === undefined, "no derived svg on the pristine identity");
    ok(firstBody.map?.strokes.length === 2, "the identity map carries both strokes");

    // ---- 4. the authoring round-trip ------------------------------------------
    const authored: WhiteboardDrawMap = {
      version: 1,
      assetId: ASSET_ID,
      strokes: [
        { id: "st-line-b", order: 0, reversed: true, splitAt: 2 },
        { id: "st-line-a", order: 1 },
      ],
      hidden: [],
    };
    const putRes = await dmPUT(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "PUT", { map: authored }, cookie), ctx);
    const putBody = (await putRes.json()) as { map?: WhiteboardDrawMap; derivedSvg?: string };
    ok(putRes.status === 200, "the valid PUT persists (200)");
    const pristineStored = (await get((await import("../src/lib/ibismuh/whiteboard/asset-store")).whiteboardAssetKey(video.id, ASSET_ID))).toString("utf8");
    const expectedDerived = applyDrawMap(pristineStored, authored);
    ok(putBody.derivedSvg !== undefined && putBody.derivedSvg === expectedDerived, "the returned derived svg IS the render's derivation (byte-identical)");

    // ---- 5. the stored map returns ----------------------------------------------
    const second = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    const secondBody = (await second.json()) as { map?: WhiteboardDrawMap; initial?: boolean; derivedSvg?: string };
    ok(second.status === 200 && secondBody.initial === false, "the stored map returns (initial false)");
    ok(secondBody.derivedSvg === expectedDerived, "the GET's derived bytes match the render's derivation");

    // ---- 6. hidden means hidden ---------------------------------------------------
    const withHide: WhiteboardDrawMap = {
      version: 1,
      assetId: ASSET_ID,
      strokes: [{ id: "st-line-a", order: 0 }],
      hidden: ["st-line-b"],
    };
    const hideRes = await dmPUT(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "PUT", { map: withHide }, cookie), ctx);
    const hideBody = (await hideRes.json()) as { derivedSvg?: string };
    ok(hideRes.status === 200 && hideBody.derivedSvg !== undefined, "the hide map persists");
    ok(!(hideBody.derivedSvg ?? "").includes('id="st-line-b"'), "the hidden stroke is ABSENT from the derived fragment");

    // ---- 7. the cover law ----------------------------------------------------------
    const broken: WhiteboardDrawMap = {
      version: 1,
      assetId: ASSET_ID,
      strokes: [{ id: "st-line-a", order: 0 }],
      hidden: [], // st-line-b nowhere — the cover law refuses
    };
    const coverRes = await dmPUT(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "PUT", { map: broken }, cookie), ctx);
    ok(coverRes.status === 400, "a map that drops a fragment id refuses (400)");
    const coverBody = (await coverRes.json()) as { errors?: string[] };
    ok((coverBody.errors ?? []).length > 0, "the validator's errors ride verbatim");

    const junkSplit: WhiteboardDrawMap = {
      version: 1,
      assetId: ASSET_ID,
      strokes: [{ id: "st-line-a", order: 0, splitAt: 999 }],
      hidden: ["st-line-b"],
    };
    const splitRes = await dmPUT(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "PUT", { map: junkSplit }, cookie), ctx);
    ok(splitRes.status === 400, "a junk split boundary refuses (400)");

    // nothing was written by the refusals — the stored map still hides b
    const afterRefusals = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    const afterRefusalsBody = (await afterRefusals.json()) as { map?: WhiteboardDrawMap };
    ok(afterRefusalsBody.map?.hidden.includes("st-line-b") === true, "the refusals wrote NOTHING (the stored map stands)");

    // ---- 8. corruption degrades honestly --------------------------------------------
    await put(whiteboardDrawMapKey(video.id, ASSET_ID), Buffer.from("{ not json", "utf8"));
    const corrupt = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    ok(corrupt.status === 409, "a corrupt stored map reads as 409");
    const corruptBody = (await corrupt.json()) as { error?: string; initial?: WhiteboardDrawMap };
    ok(typeof corruptBody.error === "string" && corruptBody.initial !== undefined, "the honest error + the pristine identity offered");

    // ---- 9. the source law -----------------------------------------------------------
    // Replace the stored fragment under the SAME id (the re-upload lane's
    // delete + re-save), with the OLD map still on disk.
    const oldMap: WhiteboardDrawMap = {
      version: 1,
      assetId: ASSET_ID,
      strokes: [
        { id: "st-line-b", order: 0 },
        { id: "st-line-a", order: 1 },
      ],
      hidden: [],
    };
    await put(whiteboardDrawMapKey(video.id, ASSET_ID), Buffer.from(JSON.stringify(oldMap), "utf8"));
    await withCtx({ userId: user.id, organizationId: org.id, role: "owner" }, async () => {
      // The re-upload lane: the row + object replaced (delete + save — the
      // same flow the palette's delete/upload affordances compose).
      await deleteVideoUpload(video.id, ASSET_ID);
      await saveVideoUpload({ id: video.id, organizationId: org.id }, { id: ASSET_ID, viewBox: { w: 100, h: 100 }, tags: ["upload"], svg: PRISTINE_V2 }, user.id);
    });
    const replaced = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    const replacedBody = (await replaced.json()) as { error?: string; initial?: WhiteboardDrawMap };
    ok(replaced.status === 409, "the replaced source invalidates the stale map (409)");
    ok(
      typeof replacedBody.error === "string" && replacedBody.initial !== undefined && replacedBody.initial.strokes.length === 3,
      "the honest error + the fresh THREE-stroke pristine identity ride together"
    );
    // the STORE reads the same truth (the load-time degradation the studio sees)
    const storeRead = await readDrawMap(video.id, ASSET_ID, PRISTINE_V2, commandCountsFor(PRISTINE_V2));
    ok(storeRead !== null && "error" in storeRead, "the store's read refuses the stale map too (the loader degrades to pristine)");

    // ---- 10. DELETE resets -------------------------------------------------------------
    const del = await dmDELETE(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "DELETE", undefined, cookie), ctx);
    ok(del.status === 200, "DELETE resets");
    const del2 = await dmDELETE(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "DELETE", undefined, cookie), ctx);
    ok(del2.status === 200, "DELETE is idempotent");
    const final = await dmGET(makeReq(`/api/videos/${video.id}/whiteboard/asset/${ASSET_ID}/draw-map`, "GET", undefined, cookie), ctx);
    const finalBody = (await final.json()) as { initial?: boolean };
    ok(final.status === 200 && finalBody.initial === true, "the pristine identity returned");
    const frag = (await get((await import("../src/lib/ibismuh/whiteboard/asset-store")).whiteboardAssetKey(video.id, ASSET_ID))).toString("utf8");
    ok(frag === PRISTINE_V2, "the FRAGMENT bytes stayed untouched through every op");
    void firstBody;
  } finally {
    // ---- scratch cleanup ----------------------------------------------------
    await rawDb.video.delete({ where: { id: video.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session2.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user2.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user2.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org2.id } }).catch(() => {});
  }

  console.log(`\n${failed === 0 ? "✓" : "✗"} WB-PRODUCTIZATION D3 draw-map route battery — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error("battery crashed:", e);
    process.exit(1);
  });
