#!/usr/bin/env node
/**
 * WB-PRODUCTIZATION Workstream B4 — the SCENE RECIPE product route battery.
 *
 * The engine's 20 pure pins (test-whiteboard-scene-recipes.mts) prove the
 * applier's laws. This battery proves the PRODUCT path around it — real
 * route handlers, the REAL tenant guard, a REAL (scratch-row) SQLite
 * database:
 *
 *   1. CATALOGUE — the GET read surface returns the closed vocabulary with
 *      honest metadata (declared footprints, required assets/compounds,
 *      roles, aspect-fit ceilings, limitations) and the LIVE registry gate.
 *   2. APPLY — an authenticated tenant applies a recipe: 200, the rev
 *      bumps, the placements and semantic stamps land, the returned
 *      project validates against the merged library, the doc persists.
 *   3. INVALIDATION — the apply stales the rendered artifacts exactly like
 *      every other visual mutation (hasVideo false, duration null).
 *   4. META PRESERVED — the doc's playbook/provenance block survives the
 *      apply (the recipe gained content; provenance is not destroyed).
 *   5. TENANT ISOLATION — another tenant's session reads and applies
 *      NOTHING on this video (404, the tenant-db scope law).
 *   6. POSITIVE CONTROL — that same tenant CAN apply on their OWN video
 *      (the 404 is isolation, not a broken route).
 *   7. STALE REV — the advisory-concurrency contract: 409 with the
 *      current doc.
 *   8. UNKNOWN RECIPE — 422 with the structured refusal; the document is
 *      untouched (no partial save).
 *   9. OVER BUDGET — 422 with the numbers; the document untouched.
 *  10. COLLISION — 422 naming the key; the document untouched.
 *  11. JUNK INPUT — missing origin / unknown scene refused readable.
 *  12. THE AGREEMENT LAW — diagnoseSceneRecipeApply IS the applier: for
 *      every shipped recipe × scenes × origins × scales, refusal non-null
 *      ⟺ apply null (and refusal null ⟹ the board lands).
 *
 *   npm run test:scene-recipe-route
 *   node --import tsx scripts/test-whiteboard-scene-recipe-route.mts
 */

import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { createSignedToken, SESSION_COOKIE } from "../src/lib/ibismuh/auth-token";
import { scaffoldWhiteboardProject, parseWhiteboardDoc, serializeWhiteboardDoc } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject, WB_BUDGETS, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { WB_COMPOUND_INDEX } from "../src/lib/ibismuh/whiteboard/compounds";
import {
  applySceneRecipe,
  diagnoseSceneRecipeApply,
  SCENE_RECIPE_IDS,
} from "../src/lib/ibismuh/whiteboard/scene-recipes";
import { GET as recipeGET, POST as recipePOST } from "../src/app/api/videos/[id]/whiteboard/scene-recipe/route";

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
const run = `wbr${Date.now().toString(36)}`;

// Dev convenience (battery-only): load the repo .env when the secret is not
// already in the environment — never overriding an explicit value.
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

// ---- fixtures ---------------------------------------------------------------

/** The near-budget scene: `n` pads of a real registry asset (the recipe's
 *  budget law then has real numbers to refuse with). */
function padsScene(project: WhiteboardProject, sceneId: string, n: number): void {
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) throw new Error(`fixture scene ${sceneId} missing`);
  scene.placements = Array.from({ length: n }, (_, i) => ({
    assetId: "droplet",
    placementId: `pad-${i + 1}`,
    placement: { x: 60 + (i % 12) * 30, y: 900 + Math.floor(i / 12) * 30, scale: 0.4, rotateDeg: 0 },
    order: i,
  }));
}

/** The collision scene: the comparison-split recipe pins the explicit key
 *  "dashed-box-after" — a board already carrying it refuses. */
function collisionScene(project: WhiteboardProject, sceneId: string): void {
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) throw new Error(`fixture scene ${sceneId} missing`);
  scene.placements = [
    {
      assetId: "dashed-box",
      placementId: "dashed-box-after",
      placement: { x: 1500, y: 300, scale: 1, rotateDeg: 0 },
      order: 0,
    },
  ];
}

async function main(): Promise<void> {
  console.log("\n◆ WB-PRODUCTIZATION B4 — the scene-recipe product route battery (real handlers)");

  // ---- the agreement law first (pure, no db) -----------------------------
  {
    console.log("\n◆ the agreement law — the diagnostic IS the applier");
    const empty: WhiteboardProject["scenes"][number] = {
      id: "scene-x",
      narration: "The agreement scene.",
      background: "#ffffff",
      placements: [],
      animations: [],
      camera: [],
    };
    const padsProject = scaffoldWhiteboardProject({
      scenes: [{ index: 1, title: "One", narration: "The first scene narration." }],
      topic: "agreement probe",
    });
    padsScene(padsProject, padsProject.scenes[0].id, 60);
    const collideProject = scaffoldWhiteboardProject({
      scenes: [{ index: 1, title: "One", narration: "The first scene narration." }],
      topic: "agreement probe",
    });
    collisionScene(collideProject, collideProject.scenes[0].id);
    let combos = 0;
    let drifts = 0;
    for (const recipeId of [...SCENE_RECIPE_IDS, "ghost-board"]) {
      for (const scene of [empty, padsProject.scenes[0], collideProject.scenes[0]]) {
        for (const origin of [
          { x: 960, y: 540 },
          { x: 300, y: 300 },
        ]) {
          for (const scale of [1, 1.3]) {
            combos++;
            const args = { ...origin, scale };
            const refusal = diagnoseSceneRecipeApply(scene, recipeId, args);
            const applied = applySceneRecipe(scene, recipeId, args);
            if ((refusal !== null) !== (applied === null)) {
              drifts++;
              console.error(`    drift: ${recipeId} @${origin.x},${origin.y}×${scale} — refusal=${refusal?.code ?? "null"} apply=${applied ? "ok" : "null"}`);
            }
            if (refusal === null && applied !== null && applied.scene.placements.length !== scene.placements.length + applied.addedKeys.length) {
              drifts++;
            }
            if (recipeId === "ghost-board" && refusal !== null && refusal.code !== "unknown-recipe") drifts++;
          }
        }
      }
    }
    ok(combos === (SCENE_RECIPE_IDS.length + 1) * 3 * 2 * 2, `the grid is complete (${combos} combos)`);
    ok(drifts === 0, "refusal non-null ⟺ apply null, every combo (no drift)");
  }

  // ---- scratch tenancy ----------------------------------------------------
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

  // The owner's video: a scaffolded doc with three fixture scenes —
  // scene-1 near budget, scene-2 carrying the collision key, scene-3 clean.
  const project = scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "One", narration: "The first scene narration for the recipe probe." },
      { index: 2, title: "Two", narration: "The second scene narration for the recipe probe." },
      { index: 3, title: "Three", narration: "The third scene narration for the recipe probe." },
    ],
    topic: "the recipe route probe",
  });
  const sceneIds = project.scenes.map((s) => s.id);
  padsScene(project, sceneIds[0], 60);
  collisionScene(project, sceneIds[1]);
  // THE REV FLOOR: a stored doc's rev starts at 1 — parseWhiteboardDoc
  // reads rev 0 as "no project" (the null-doc convention). The fixture
  // seeds the standing first revision.
  const docRev = 1;
  const meta = {
    playbook: { id: "clarity-motion", version: "1.0.0", scope: "unmodified-only" as const, resolutionHash: "probe-hash", adapterVersion: "probe" },
  };

  const video = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "recipe route probe",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The first scene narration for the recipe probe." }]),
      hasVideo: true,
      videoDuration: 42,
      whiteboardProject: serializeWhiteboardDoc({ rev: docRev, project, meta }),
    },
  });
  const videoOther = await rawDb.video.create({
    data: {
      organizationId: org2.id,
      topic: "other tenant probe",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The other tenant's scene." }]),
      whiteboardProject: serializeWhiteboardDoc({
        rev: 1,
        project: scaffoldWhiteboardProject({
          scenes: [{ index: 1, title: "One", narration: "The other tenant's scene." }],
          topic: "the other tenant's board",
        }),
      }),
    },
  });
  const otherSceneId = (
    parseWhiteboardDoc((await rawDb.video.findUnique({ where: { id: videoOther.id } }))?.whiteboardProject ?? null)?.project.scenes[0]?.id
  ) ?? "scene-1";
  const videoBare = await rawDb.video.create({
    data: {
      organizationId: org2.id,
      topic: "bare tenant probe",
      niche: "test",
      format: "story",
      renderMode: "whiteboard",
      scenes: JSON.stringify([{ index: 1, title: "One", narration: "The bare tenant's scene." }]),
    },
  });

  const ctx = { params: Promise.resolve({ id: video.id }) };
  const ctxOther = { params: Promise.resolve({ id: videoOther.id }) };

  try {
    // ---- 1. the catalogue -------------------------------------------------
    const catRes = await recipeGET(makeReq(`/api/videos/${video.id}/whiteboard/scene-recipe`, "GET", undefined, cookie), ctx);
    const cat = (await catRes.json()) as {
      recipes?: Array<Record<string, unknown>>;
      budget?: { placementsPerScene: number };
      notes?: string[];
    };
    ok(catRes.status === 200, "the catalogue reads (200)");
    ok((cat.recipes ?? []).length === SCENE_RECIPE_IDS.length, `the closed vocabulary (${SCENE_RECIPE_IDS.length} recipes)`);
    ok(
      (cat.recipes ?? []).every(
        (r) =>
          typeof r.id === "string" &&
          typeof r.label === "string" &&
          typeof r.intent === "string" &&
          typeof r.footprint === "object" &&
          Array.isArray(r.requiredAssets) &&
          Array.isArray(r.requiredCompounds) &&
          Array.isArray(r.roles) &&
          typeof r.aspectFit === "object" &&
          Array.isArray(r.limitations) &&
          typeof r.available === "boolean"
      ),
      "every entry carries the honest metadata contract"
    );
    ok((cat.recipes ?? []).every((r) => r.available === true), "every shipped recipe passes the LIVE registry gate");
    const farm = (cat.recipes ?? []).find((r) => r.id === "farm-system-board");
    const farmParts = WB_COMPOUND_INDEX.get("smart-farm-system")?.parts.length ?? -1;
    ok(
      farm?.hasCompound === true && farm?.placementsAdded === farmParts + 2 && (farm?.hasMixedCluster === true),
      `the compound recipe's budget math is the registry's truth (${farmParts} parts + 2 primitives)`
    );
    const stakeholder = (cat.recipes ?? []).find((r) => r.id === "stakeholder-map");
    ok(stakeholder?.placementsAdded === 6, "the primitive recipe counts its steps");
    const split = (cat.recipes ?? []).find((r) => r.id === "comparison-split");
    ok(
      Array.isArray(split?.limitations) && (split?.limitations as string[]).some((l) => l.includes("explicit placement keys")),
      "the explicit-key recipe names its collision law in the limitations"
    );
    ok(typeof cat.budget?.placementsPerScene === "number", "the budget rides the catalogue");

    // the catalogue reads even with no doc (it needs the video row only)
    const catOther = await recipeGET(makeReq(`/api/videos/${videoOther.id}/whiteboard/scene-recipe`, "GET", undefined, cookie2), ctxOther);
    ok(catOther.status === 200, "the catalogue reads on a doc-less video (200)");

    // ---- 2. the apply ------------------------------------------------------
    const applyRes = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "stakeholder-map", origin: { x: 960, y: 540 }, rev: docRev },
        cookie
      ),
      ctx
    );
    const appliedBody = (await applyRes.json()) as {
      rev?: number;
      project?: WhiteboardProject;
      receipt?: { recipeId: string; addedKeys: string[]; clusterKeys: string[]; instanceIds: string[]; placementsBefore: number; placementsAfter: number };
      error?: string;
      refusal?: { code: string };
    };
    ok(applyRes.status === 200, "the apply lands (200)");
    ok(appliedBody.rev === docRev + 1, `the rev bumps (${docRev} → ${appliedBody.rev})`);
    ok(
      (appliedBody.receipt?.addedKeys ?? []).length === 6 && (appliedBody.receipt?.clusterKeys ?? []).includes("stakeholders"),
      "the receipt hands back the added keys and the clusters"
    );
    const sceneAfter = appliedBody.project?.scenes.find((s) => s.id === sceneIds[2]);
    ok(
      sceneAfter !== undefined && sceneAfter.placements.length === (appliedBody.receipt?.placementsAfter ?? -1),
      "the scene grew by the recipe's placements"
    );
    ok(
      sceneAfter !== undefined && typeof sceneAfter.semanticGroups === "object" && sceneAfter.semanticGroups !== null && "stakeholders" in (sceneAfter.semanticGroups ?? {}),
      "the semantic stamps landed on the scene"
    );
    const mergedLib = loadLibrary([]);
    ok(
      validateWhiteboardProject(appliedBody.project, mergedLib.libraryIndex).project !== null,
      "the returned project validates against the merged library"
    );
    const stored = parseWhiteboardDoc((await rawDb.video.findUnique({ where: { id: video.id } }))?.whiteboardProject ?? null);
    ok(stored?.rev === docRev + 1, "the doc persisted through the ONE write authority");
    ok(stored?.meta?.playbook?.id === "clarity-motion", "the playbook meta block survived the apply");

    // ---- 3. the invalidation ------------------------------------------------
    const rowAfter = await rawDb.video.findUnique({ where: { id: video.id } });
    ok(rowAfter?.hasVideo === false && rowAfter?.videoDuration === null, "the rendered artifacts staled (hasVideo false, duration null)");

    // ---- 4. the repeat apply (positive flow control) ------------------------
    const repeat = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "journey-board", origin: { x: 960, y: 540 }, rev: docRev + 1 },
        cookie
      ),
      ctx
    );
    ok(repeat.status === 200, "a second apply on the fresh rev lands");

    // ---- 5. tenant isolation ------------------------------------------------
    // The attacker's cookie against the OWNER's video ctx — the tenant-db
    // scope law answers 404 (the row is invisible across orgs).
    const isoGet = await recipeGET(makeReq(`/api/videos/${video.id}/whiteboard/scene-recipe`, "GET", undefined, cookie2), ctx);
    ok(isoGet.status === 404, "another tenant's catalogue read on this video refuses (404)");
    const isoPost = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "stakeholder-map", origin: { x: 960, y: 540 } },
        cookie2
      ),
      ctx
    );
    ok(isoPost.status === 404, "another tenant's apply refuses (404)");

    // ---- 6. the positive tenant control -------------------------------------
    const ownPost = await recipePOST(
      makeReq(
        `/api/videos/${videoOther.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: otherSceneId, recipeId: "process-lane", origin: { x: 540, y: 540 } },
        cookie2
      ),
      ctxOther
    );
    ok(ownPost.status === 200, "the same tenant applies on their OWN video (200 — the 404 was isolation, not breakage)");

    // ---- 7. the stale rev ----------------------------------------------------
    const stale = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "cycle-board", origin: { x: 960, y: 540 }, rev: 99 },
        cookie
      ),
      ctx
    );
    ok(stale.status === 409, "a stale rev refuses (409)");
    const staleBody = (await stale.json()) as { current?: { rev: number } };
    ok(typeof staleBody.current?.rev === "number", "the 409 carries the server's current rev");

    // ---- 8. the unknown recipe ------------------------------------------------
    const revBeforeUnknown = (parseWhiteboardDoc((await rawDb.video.findUnique({ where: { id: video.id } }))?.whiteboardProject ?? null))?.rev;
    const unknown = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "ghost-board", origin: { x: 960, y: 540 } },
        cookie
      ),
      ctx
    );
    const unknownBody = (await unknown.json()) as { refusal?: { code: string } };
    ok(unknown.status === 422, "an unknown recipe refuses (422)");
    ok(unknownBody.refusal?.code === "unknown-recipe", "the structured refusal names the verdict");
    const revAfterUnknown = (parseWhiteboardDoc((await rawDb.video.findUnique({ where: { id: video.id } }))?.whiteboardProject ?? null))?.rev;
    ok(revBeforeUnknown === revAfterUnknown, "the document is untouched (no partial save)");

    // ---- 9. the budget refusal --------------------------------------------------
    const overBudget = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[0], recipeId: "stakeholder-map", origin: { x: 960, y: 540 } },
        cookie
      ),
      ctx
    );
    const budgetBody = (await overBudget.json()) as { refusal?: { code: string; current?: number; adding?: number; budget?: number; detail?: string } };
    ok(overBudget.status === 422, "the over-budget apply refuses (422)");
    ok(
      budgetBody.refusal?.code === "over-budget" && budgetBody.refusal.current === 60 && budgetBody.refusal.budget === WB_BUDGETS.placementsPerScene,
      `the refusal carries the numbers (60 + 6 > ${WB_BUDGETS.placementsPerScene})`
    );

    // ---- 10. the collision refusal ----------------------------------------------
    const collide = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[1], recipeId: "comparison-split", origin: { x: 960, y: 540 } },
        cookie
      ),
      ctx
    );
    const collideBody = (await collide.json()) as { refusal?: { code: string; key?: string } };
    ok(collide.status === 422, "the collision apply refuses (422)");
    ok(collideBody.refusal?.code === "placement-collision" && collideBody.refusal.key === "dashed-box-after", "the refusal names the colliding key");

    // ---- 11. the junk input -------------------------------------------------------
    const junkOrigin = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: sceneIds[2], recipeId: "cycle-board" },
        cookie
      ),
      ctx
    );
    ok(junkOrigin.status === 400, "a missing origin refuses (400)");
    const ghostScene = await recipePOST(
      makeReq(
        `/api/videos/${video.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: "scene-ghost", recipeId: "cycle-board", origin: { x: 960, y: 540 } },
        cookie
      ),
      ctx
    );
    ok(ghostScene.status === 404, "an unknown scene refuses (404)");

    // ---- 12. the doc-less apply ---------------------------------------------------
    const noDoc = await recipePOST(
      makeReq(
        `/api/videos/${videoBare.id}/whiteboard/scene-recipe`,
        "POST",
        { sceneId: "scene-1", recipeId: "cycle-board", origin: { x: 540, y: 540 } },
        cookie2
      ),
      { params: Promise.resolve({ id: videoBare.id }) }
    );
    ok(noDoc.status === 400, "an apply without a doc refuses (400)");
    void ownPost;
  } finally {
    // ---- scratch cleanup ----------------------------------------------------
    await rawDb.video.delete({ where: { id: video.id } }).catch(() => {});
    await rawDb.video.delete({ where: { id: videoOther.id } }).catch(() => {});
    await rawDb.video.delete({ where: { id: videoBare.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session2.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user2.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user2.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org2.id } }).catch(() => {});
  }

  console.log(`\n${failed === 0 ? "✓" : "✗"} WB-PRODUCTIZATION B4 scene-recipe route battery — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error("battery crashed:", e);
    process.exit(1);
  });
