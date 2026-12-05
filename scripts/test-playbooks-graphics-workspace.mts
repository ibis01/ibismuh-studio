#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Five (5b) — the graphics2d direction WORKSPACE
 * battery: the review → apply transaction through the REAL route
 * handlers, the REAL tenant guard and a REAL (scratch-row) database —
 * the whiteboard workspace battery's twin, mirrored onto the graphics
 * contract.
 *
 *   DATABASE_URL=... IBISMUH_STUDIO_AUTH_SECRET=... \
 *     node --import tsx scripts/test-playbooks-graphics-workspace.mts
 *   (wired into `npm run check` after the graphics2d contract battery)
 *
 * The pins (the Phase Two gate's transaction laws on the graphics lane):
 *   1. THE GUARD — the resolve + apply endpoints answer 401 without a
 *      session (no anonymous playbook surface).
 *   2. THE RESOLVE ENDPOINT — a valid request returns the full resolution
 *      (wbresg1- hash, changes, preserved, currentRev); an unknown
 *      playbook is a typed 422; a missing doc is a 400.
 *   3. THE REVISION LAW — an apply against a stale rev is a 409 that
 *      WRITES NOTHING (the doc keeps its rev + bytes).
 *   4. THE HASH LAW — an apply whose approved hash differs from a fresh
 *      resolution of the CURRENT doc is a 409 that carries the FRESH hash.
 *   5. THE CONFLICT LAW — a resolution carrying conflicts is a 422 (never
 *      silently applied), and the write that follows the refusal leaves
 *      the doc untouched.
 *   6. THE HAPPY PATH — a matching apply persists rev+1 WITH the meta
 *      block (playbook id/version/scope/hash/appliedAt + provenance), the
 *      proposed doc (recipe stamped), and invalidates rendered artifacts.
 *   7. IDEMPOTENCE THROUGH THE API — resolving the APPLIED doc again
 *      proposes ZERO changes; a second apply with the new hash changes no
 *      doc bytes.
 *   8. LEGACY INVARIANCE — a doc WITHOUT meta resolves conservatively and
 *      applies cleanly (the additive law end-to-end).
 *   9. THE SOURCE LAWS — the PUT route's playbookApply path never trusts
 *      client doc bytes (the server re-resolves); the GET returns the
 *      meta block; the recipe stamp SURVIVES the envelope round-trip (the
 *      strict-write fix the 5b battery caught).
 */

import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { createSignedToken, SESSION_COOKIE } from "../src/lib/ibismuh/auth-token";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
import {
  serializeGraphicsProject,
  parseGraphicsProject,
} from "../src/lib/ibismuh/graphics/types";
import { resolveGraphicsPlaybook } from "../src/lib/ibismuh/playbooks/resolver-graphics2d";
import { GET as gfxGET, PUT as gfxPUT } from "../src/app/api/videos/[id]/graphics/route";
import { POST as resolvePOST } from "../src/app/api/videos/[id]/graphics/playbook/resolve/route";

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
const run = `pbg${Date.now().toString(36)}`;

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

async function main(): Promise<void> {
  console.log("\n◆ WB-PLAYBOOKS Phase Five (5b) — the graphics workspace battery (real handlers)");

  // ---- scratch tenancy (unique run ids; deleted in finally) -------------
  const org = await rawDb.organization.create({ data: { name: `PBG ${run}`, slug: `pbg-${run}` } });
  const user = await rawDb.user.create({
    data: { email: `pbg-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
  });
  await rawDb.membership.create({ data: { userId: user.id, organizationId: org.id, role: "owner" } });
  const session = await rawDb.session.create({
    data: {
      userId: user.id,
      organizationId: org.id,
      expiresAt: new Date(Date.now() + 3600_000),
    },
  });
  const secret = process.env.IBISMUH_STUDIO_AUTH_SECRET;
  if (!secret) throw new Error("IBISMUH_STUDIO_AUTH_SECRET must be set for this battery");
  const cookie = await createSignedToken("session", 3600, secret, { uid: user.id, jti: session.id });
  if (!cookie) throw new Error("session token mint failed");

  const video = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "playbook graphics workspace probe",
      niche: "test",
      format: "story",
      renderMode: "graphics",
      scenes: JSON.stringify([
        { index: 1, title: "One", narration: "The first scene narration for the graphics probe." },
        { index: 2, title: "Two", narration: "The second scene narration for the graphics probe." },
      ]),
    },
  });

  const scaffolded = scaffoldGraphicsDoc({
    scenes: [
      { index: 1, title: "One", narration: "The first scene narration for the graphics probe." },
      { index: 2, title: "Two", narration: "The second scene narration for the graphics probe." },
    ],
    topic: "playbook graphics workspace probe",
  });
  await rawDb.video.update({
    where: { id: video.id },
    data: { graphicsDoc: serializeGraphicsProject({ rev: 1, doc: scaffolded }) },
  });

  const ctxParams = { params: Promise.resolve({ id: video.id }) };

  try {
    // =====================================================================
    console.log("\n◆ 1. THE GUARD — no anonymous playbook surface");
    // =====================================================================
    {
      const anon = await resolvePOST(makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }), ctxParams);
      ok(anon.status === 401, "the resolve endpoint answers 401 without a session");
      const anonPut = await gfxPUT(makeReq(`/api/videos/${video.id}/graphics`, "PUT", { playbookApply: {} }), ctxParams);
      ok(anonPut.status === 401, "the apply endpoint answers 401 without a session");
    }

    // =====================================================================
    console.log("\n◆ 2. THE RESOLVE ENDPOINT — full result, typed failures");
    // =====================================================================
    {
      // A video with NO graphics doc is a 400 (a separate scratch row).
      const bare = await rawDb.video.create({
        data: {
          organizationId: org.id,
          topic: "bare graphics probe",
          niche: "test",
          format: "story",
          renderMode: "graphics",
        },
      });
      const missing = await resolvePOST(
        makeReq(`/api/videos/${bare.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        { params: Promise.resolve({ id: bare.id }) }
      );
      ok(missing.status === 400, "a video without a graphics doc is a 400");
      await rawDb.video.delete({ where: { id: bare.id } }).catch(() => {});

      const good = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      ok(good.status === 200, "a valid resolve request answers 200");
      const body = (await good.json()) as { resolution: { ok: boolean; resolutionHash?: string; changes: unknown[] }; currentRev: number };
      ok(body.resolution?.ok === true, "the resolution carries ok:true");
      ok(typeof body.resolution.resolutionHash === "string" && body.resolution.resolutionHash.startsWith("wbresg1-"), "the resolution carries the wbresg1- hash");
      ok(body.currentRev === 1, "currentRev matches the doc rev (1)");
    }
    {
      const unknown = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "bold-social-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      ok(unknown.status === 422, "an unknown playbook is a typed 422");
      const body = (await unknown.json()) as { resolution: { ok: boolean; code: string } };
      ok(body.resolution?.ok === false && body.resolution?.code === "unknown_playbook", "the typed failure names unknown_playbook");
    }

    // ---- capture a resolution for the apply pins --------------------------
    const res1 = await resolvePOST(
      makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
      ctxParams
    );
    const r1 = (await res1.json()) as {
      resolution: { ok: boolean; resolutionHash: string; meta?: { playbook?: { resolutionHash: string } }; conflicts: unknown[] };
      currentRev: number;
    };
    ok(res1.status === 200 && r1.resolution.ok, "the clarity-motion review resolved");

    // =====================================================================
    console.log("\n◆ 3. THE REVISION LAW — a stale rev writes NOTHING");
    // =====================================================================
    {
      const stale = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: 99,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: r1.resolution.meta?.playbook?.resolutionHash ?? r1.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      ok(stale.status === 409, "a stale rev is a 409");
      const after = await rawDb.video.findUnique({ where: { id: video.id } });
      const doc = parseGraphicsProject(after?.graphicsDoc ?? null);
      ok(doc?.rev === 1, "the doc rev is UNCHANGED after the refused apply");
      ok(
        doc !== null && !JSON.stringify(doc.doc).includes('"recipe":"chart-grow"'),
        "the doc bytes are UNCHANGED after the refused apply (no recipe stamp landed)"
      );
    }

    // =====================================================================
    console.log("\n◆ 4. THE HASH LAW — a drifted approval is never applied");
    // =====================================================================
    {
      const drifted = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: 1,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: "wbresg1-deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
          },
        }, cookie),
        ctxParams
      );
      ok(drifted.status === 409, "a fabricated hash is a 409");
      const body = (await drifted.json()) as { freshHash?: string };
      ok(typeof body.freshHash === "string" && body.freshHash.startsWith("wbresg1-"), "the refusal carries the FRESH hash (recompute guidance)");
    }

    // =====================================================================
    console.log("\n◆ 5. THE CONFLICT LAW — a conflicting resolution never lands");
    // =====================================================================
    {
      // Stamp the doc with a DIFFERENT recipe — the clarity-motion
      // binding then conflicts (the record's hard constraint).
      const stamped = structuredClone(scaffolded);
      stamped.recipe = "timeline-steps";
      await rawDb.video.update({
        where: { id: video.id },
        data: { graphicsDoc: serializeGraphicsProject({ rev: 2, doc: stamped }) },
      });
      const review = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      const rr = (await review.json()) as { resolution: { ok: boolean; conflicts: { path: string }[]; meta?: { playbook?: { resolutionHash: string } }; resolutionHash: string }; currentRev: number };
      ok(review.status === 200 && rr.resolution.conflicts.length === 1, "the conflicting review resolves WITH the conflict evidence");
      ok(rr.resolution.conflicts[0]?.path === "recipe", "the conflict names the recipe path");
      const blocked = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: 2,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: rr.resolution.meta?.playbook?.resolutionHash ?? rr.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      ok(blocked.status === 422, "the conflicting apply is a 422");
      const after = parseGraphicsProject((await rawDb.video.findUnique({ where: { id: video.id } }))?.graphicsDoc ?? null);
      ok(after?.rev === 2 && after.doc.recipe === "timeline-steps", "the conflicting apply wrote NOTHING (rev + recipe intact)");

      // Restore the clean doc for the happy path.
      await rawDb.video.update({
        where: { id: video.id },
        data: { graphicsDoc: serializeGraphicsProject({ rev: 1, doc: scaffolded }) },
      });
    }

    // =====================================================================
    console.log("\n◆ 6. THE HAPPY PATH — apply persists the exact reviewed resolution");
    // =====================================================================
    let appliedRev = 0;
    {
      const fresh = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      const fr = (await fresh.json()) as { resolution: { ok: boolean; meta?: { playbook?: { resolutionHash: string } }; resolutionHash: string }; currentRev: number };
      const apply = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: fr.currentRev,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: fr.resolution.meta?.playbook?.resolutionHash ?? fr.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      ok(apply.status === 200, "the matching apply answers 200");
      const ab = (await apply.json()) as { rev: number; doc: { recipe?: string }; meta?: { playbook?: { id: string; appliedAt?: string; resolutionHash: string }, provenance?: Record<string, string> } };
      appliedRev = ab.rev;
      ok(ab.rev === 2, "the rev bumped exactly once (2)");
      ok(ab.doc?.recipe === "chart-grow", "the proposed recipe landed (chart-grow)");
      ok(ab.meta?.playbook?.id === "clarity-motion", "the meta carries the playbook identity");
      ok(typeof ab.meta?.playbook?.appliedAt === "string", "the meta carries the appliedAt stamp (apply-time, not resolution-time)");
      ok(typeof ab.meta?.provenance === "object" && Object.keys(ab.meta.provenance ?? {}).length > 0, "the meta carries the provenance map");

      // The DB row holds the same story.
      const row = await rawDb.video.findUnique({ where: { id: video.id } });
      const doc = parseGraphicsProject(row?.graphicsDoc ?? null);
      ok(doc?.rev === 2, "the persisted doc rides rev 2");
      ok(doc?.meta?.playbook?.id === "clarity-motion", "the persisted meta rides the playbook block");
      ok(doc?.doc?.recipe === "chart-grow", "the persisted doc carries the recipe stamp — the strict write no longer drops it");
      ok(row?.hasVideo === false, "the rendered artifacts were invalidated (hasVideo false)");

      // The GET returns the meta block (the panel reads it).
      const get = await gfxGET(makeReq(`/api/videos/${video.id}/graphics`, "GET", undefined, cookie), ctxParams);
      const gb = (await get.json()) as { rev: number; meta?: { playbook?: { id: string } } };
      ok(get.status === 200 && gb.meta?.playbook?.id === "clarity-motion", "the GET returns the meta block for the editor");
    }

    // =====================================================================
    console.log("\n◆ 7. IDEMPOTENCE THROUGH THE API — re-resolving proposes ZERO");
    // =====================================================================
    {
      const again = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      const ar = (await again.json()) as { resolution: { ok: boolean; changes: unknown[]; meta?: { playbook?: { resolutionHash: string } }; resolutionHash: string } };
      ok(again.status === 200 && ar.resolution.ok, "the applied doc re-resolves");
      ok(ar.resolution.changes.length === 0, "the re-resolution proposes ZERO changes (idempotence)");

      // A second apply with the NEW hash is a no-op write (doc identical).
      const before = parseGraphicsProject((await rawDb.video.findUnique({ where: { id: video.id } }))?.graphicsDoc ?? null);
      const apply2 = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: appliedRev,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: ar.resolution.meta?.playbook?.resolutionHash ?? ar.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      ok(apply2.status === 200, "the idempotent second apply answers 200");
      const ab2 = (await apply2.json()) as { rev: number; doc: unknown };
      ok(ab2.rev === appliedRev + 1, "the second apply still bumps the rev once");
      ok(JSON.stringify(ab2.doc) === JSON.stringify(before?.doc), "the second apply changes NO doc bytes");
    }

    // =====================================================================
    console.log("\n◆ 8. LEGACY INVARIANCE THROUGH THE API — no meta, clean apply");
    // =====================================================================
    {
      // Wipe the meta (simulate a pre-playbook doc) and apply again.
      await rawDb.video.update({
        where: { id: video.id },
        data: { graphicsDoc: serializeGraphicsProject({ rev: 1, doc: scaffolded }) },
      });
      const fresh = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      const fr = (await fresh.json()) as { resolution: { ok: boolean; meta?: { playbook?: { resolutionHash: string } }; resolutionHash: string } };
      ok(fresh.status === 200 && fr.resolution.ok, "the legacy doc resolves without meta");
      const apply = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: 1,
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: fr.resolution.meta?.playbook?.resolutionHash ?? fr.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      ok(apply.status === 200, "the legacy doc applies cleanly");
      const ab = (await apply.json()) as { rev: number; meta?: { playbook?: { id: string } } };
      ok(ab.meta?.playbook?.id === "clarity-motion", "the legacy apply gains its meta block");
    }

    // =====================================================================
    console.log("\n◆ 9. THE SOURCE LAWS — the route never trusts client bytes");
    // =====================================================================
    {
      // Reset to the clean scaffold.
      await rawDb.video.update({
        where: { id: video.id },
        data: { graphicsDoc: serializeGraphicsProject({ rev: 1, doc: scaffolded }) },
      });
      // A playbookApply PUT that ALSO carries fabricated `doc` bytes:
      // the doc body must be IGNORED (the server re-resolves).
      const fabricated = structuredClone(scaffolded);
      fabricated.recipe = "final-summary";
      const fresh = await resolvePOST(
        makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
        ctxParams
      );
      const fr = (await fresh.json()) as { resolution: { ok: boolean; meta?: { playbook?: { resolutionHash: string } }; resolutionHash: string }; currentRev: number };
      const apply = await gfxPUT(
        makeReq(`/api/videos/${video.id}/graphics`, "PUT", {
          rev: fr.currentRev,
          doc: fabricated, // the lie
          playbookApply: {
            playbookId: "clarity-motion",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            overrides: {},
            resolutionHash: fr.resolution.meta?.playbook?.resolutionHash ?? fr.resolution.resolutionHash,
          },
        }, cookie),
        ctxParams
      );
      const ab = (apply.status === 200 ? ((await apply.json()) as { doc: { recipe?: string } }) : null);
      ok(apply.status === 200 && ab !== null, "the fabricated-bytes apply still answers 200");
      ok(
        ab !== null && ab.doc.recipe !== "final-summary",
        "the fabricated doc bytes were IGNORED (the server's resolution landed)"
      );
    }

    // A determinism cross-check: the route's fresh hash equals a direct
    // resolver run over the same doc (ONE computation, two entry points).
    {
      const row = await rawDb.video.findUnique({ where: { id: video.id } });
      const doc = parseGraphicsProject(row?.graphicsDoc ?? null);
      if (doc?.doc) {
        const direct = resolveGraphicsPlaybook({
          doc: doc.doc,
          playbookId: "clarity-motion",
          playbookVersion: "1.0.0",
          lane: "graphics2d",
          applyScope: "unmodified-only",
          ...(doc.meta?.provenance ? { provenance: doc.meta.provenance } : {}),
        });
        const viaRoute = await resolvePOST(
          makeReq(`/api/videos/${video.id}/graphics/playbook/resolve`, "POST", { playbookId: "clarity-motion", playbookVersion: "1.0.0", applyScope: "unmodified-only" }, cookie),
          ctxParams
        );
        const vr = (await viaRoute.json()) as { resolution: { resolutionHash?: string } };
        ok(
          direct.ok && direct.resolutionHash === vr.resolution.resolutionHash,
          "the route's hash equals the direct resolver's hash (ONE computation)"
        );
      }
    }
  } finally {
    // ---- scratch cleanup --------------------------------------------------
    await rawDb.video.delete({ where: { id: video.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org.id } }).catch(() => {});
  }

  console.log(`\n${failed === 0 ? "✓" : "✗"} WB-PLAYBOOKS Phase Five (5b) graphics workspace battery — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error("battery crashed:", e);
    process.exit(1);
  });
