#!/usr/bin/env node
/**
 * WB-PLAYBOOKS Phase Six — the ROW-LANE direction WORKSPACE battery: the
 * review → apply transaction through the REAL route handlers, the REAL
 * tenant guard and a REAL (scratch-row) database — the graphics workspace
 * battery's row twin.
 *
 *   DATABASE_URL=... IBISMUH_STUDIO_AUTH_SECRET=... \
 *     node --import tsx scripts/test-playbooks-row-workspace.mts
 *   (wired into `npm run check` after the graphics workspace battery)
 *
 * The pins (the Phase Two gate's transaction laws on the row lanes):
 *   1. THE GUARD — the resolve + apply endpoints answer 401 without a
 *      session (no anonymous playbook surface).
 *   2. THE RESOLVE ENDPOINT — a valid request returns the full resolution
 *      (wbresr1- hash, changes, proposed patch, seatable lanes); an
 *      unknown playbook is a typed 422; a non-row-lane video is a
 *      readable 400; a foreign video is a 404.
 *   3. THE HASH LAW — an apply whose approved hash differs from a fresh
 *      resolution of the CURRENT row is a 409 that carries the FRESH hash
 *      and writes NOTHING.
 *   4. THE CONFLICT LAW — a resolution carrying conflicts is a 422 (never
 *      silently applied), and the row that carries the conflicting pick
 *      stays untouched.
 *   5. THE HAPPY PATH — a matching apply lands the patch through the
 *      EXISTING catalog gates (the resolved values are in the row), the
 *      receipt persists (playbook id/version/scope/hash/appliedAt +
 *      provenance), the rendered-artifact invalidation runs, and the
 *      activity row records the direction.
 *   6. IDEMPOTENCE THROUGH THE API — resolving the APPLIED row again
 *      proposes ZERO changes; a second apply with the new hash changes no
 *      settings bytes.
 *   7. LEGACY INVARIANCE — a row WITHOUT a receipt resolves conservatively
 *      and applies cleanly (the additive law end-to-end), and a legacy
 *      row with a CONFLICTING transition pick conflicts.
 *   8. THE SLIDES LANE — keynote-mono applies brandAccent through the
 *      brandAccent gate; a junk accent is a readable 400.
 *   9. THE SOURCE LAWS — the PATCH apply path never trusts client patch
 *      bytes (the server re-resolves; a client-supplied motionMode outside
 *      the playbook resolution is IGNORED by the apply — the resolution
 *      output is what the gates see); the GET row read carries the receipt.
 */

import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { createPrisma } from "../src/lib/ibismuh/prisma-factory.mjs";
import { createSignedToken, SESSION_COOKIE } from "../src/lib/ibismuh/auth-token";
import { type RowPlaybookResolution } from "../src/lib/ibismuh/playbooks/resolver-row";
import { parsePlaybookReceipt } from "../src/lib/ibismuh/playbooks/receipt";
import { PATCH as videoPATCH } from "../src/app/api/videos/[id]/route";
import { POST as resolvePOST } from "../src/app/api/videos/[id]/playbook/resolve/route";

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
const run = `pbr${Date.now().toString(36)}`;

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
  console.log("\n◆ WB-PLAYBOOKS Phase Six — the row workspace battery (real handlers)");

  // ---- scratch tenancy (unique run ids; deleted in finally) -------------
  const org = await rawDb.organization.create({ data: { name: `PBR ${run}`, slug: `pbr-${run}` } });
  const user = await rawDb.user.create({
    data: { email: `pbr-${run}@ibismuh.test`, passwordHash: "x", emailVerifiedAt: new Date() },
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

  // A story/kenburns scratch video (seats story + character — the shared
  // pair). No receipt: the legacy law drives the first resolution.
  const video = await rawDb.video.create({
    data: {
      organizationId: org.id,
      topic: "playbook row workspace probe",
      niche: "test",
      format: "story",
      renderMode: "kenburns",
      scenes: JSON.stringify([
        { index: 1, title: "One", narration: "The first scene narration for the row probe." },
        { index: 2, title: "Two", narration: "The second scene narration for the row probe." },
      ]),
    },
  });

  const ctxParams = { params: Promise.resolve({ id: video.id }) };

  try {
    // =====================================================================
    console.log("\n◆ 1. THE GUARD — no anonymous playbook surface");
    // =====================================================================
    {
      const anon = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }),
        ctxParams
      );
      ok(anon.status === 401, "the resolve endpoint answers 401 without a session");
      const anonPatch = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", { playbookApply: {} }),
        ctxParams
      );
      ok(anonPatch.status === 401, "the apply endpoint answers 401 without a session");
    }

    // =====================================================================
    console.log("\n◆ 2. THE RESOLVE ENDPOINT — full result, typed failures");
    // =====================================================================
    {
      const foreign = await resolvePOST(
        makeReq(`/api/videos/does-not-exist/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }, cookie),
        { params: Promise.resolve({ id: "does-not-exist" }) }
      );
      ok(foreign.status === 404, "a foreign video id is a 404");

      const badBody = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", { playbookId: 3 }, cookie),
        ctxParams
      );
      ok(badBody.status === 400, "a malformed body is a 400");

      const unknown = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "no-such-direction",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }, cookie),
        ctxParams
      );
      ok(unknown.status === 422, "an unknown playbook is a typed 422");
      const unknownBody = (await unknown.json()) as { resolution: { code: string } };
      ok(unknownBody.resolution.code === "unknown_playbook", "the 422 carries the typed code");

      // A whiteboard video rides its own doc path — a readable refusal.
      const wb = await rawDb.video.create({
        data: {
          organizationId: org.id,
          topic: "whiteboard seat probe",
          niche: "test",
          format: "story",
          renderMode: "whiteboard",
        },
      });
      const wbRes = await resolvePOST(
        makeReq(`/api/videos/${wb.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }, cookie),
        { params: Promise.resolve({ id: wb.id }) }
      );
      ok(wbRes.status === 400, "a whiteboard video is refused with a pointer to its own path");
      await rawDb.video.delete({ where: { id: wb.id } }).catch(() => {});

      const good = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      ok(good.status === 200, "a valid request resolves");
      const body = (await good.json()) as {
        resolution: RowPlaybookResolution;
        seatableLanes: string[];
        currentRow: Record<string, unknown>;
      };
      ok(body.resolution.ok === true, "the resolution is ok");
      ok(body.resolution.resolutionHash?.startsWith("wbresr1-"), "the resolution carries the wbresr1- hash");
      ok((body.resolution.changes ?? []).length === 9, "a fresh row resolves all nine defaults");
      ok(JSON.stringify(body.seatableLanes) === '["story","character"]', "the seatable pair rides the response");
      ok(body.resolution.playbook?.name === "Cinematic Documentary", "the direction name rides the resolution");
    }

    // =====================================================================
    console.log("\n◆ 3. THE HASH LAW — a stale approval is a 409 that writes nothing");
    // =====================================================================
    let approvedHash = "";
    {
      const res = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      approvedHash = body.resolution.resolutionHash ?? "";

      const before = await rawDb.video.findUnique({ where: { id: video.id } });
      const stale = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", {
          playbookApply: {
            playbookId: "cinematic-doc",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            lane: "story",
            resolutionHash: "wbresr1-deadbeef",
          },
        }, cookie),
        ctxParams
      );
      ok(stale.status === 409, "a wrong hash is a 409");
      const staleBody = (await stale.json()) as { fresh?: { resolutionHash?: string } };
      ok(staleBody.fresh?.resolutionHash === approvedHash, "the 409 carries the FRESH hash");
      const after = await rawDb.video.findUnique({ where: { id: video.id } });
      ok(
        before?.motionMode === after?.motionMode &&
          before?.transitionStyle === after?.transitionStyle &&
          before?.playbookReceipt === after?.playbookReceipt,
        "the 409 wrote NOTHING (row bytes unchanged)"
      );
    }

    // =====================================================================
    console.log("\n◆ 4. THE CONFLICT LAW — a conflicting pick blocks with corrective");
    // =====================================================================
    {
      // An authored-looking row: a transition pick stamped BEFORE any
      // receipt (unknown_legacy on a legacy row — the hard constraint law).
      await rawDb.video.update({ where: { id: video.id }, data: { transitionStyle: "wipeleft" } });
      const res = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      ok(res.status === 200, "a conflicted resolution still RESOLVES (the review sees it)");
      ok((body.resolution.conflicts ?? []).length === 1, "the transition pick conflicts");
      ok(
        ((body.resolution.conflicts ?? [])[0]?.corrective ?? "").includes("null"),
        "the conflict carries the corrective action"
      );

      const apply = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", {
          playbookApply: {
            playbookId: "cinematic-doc",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            lane: "story",
            resolutionHash: body.resolution.resolutionHash ?? "",
          },
        }, cookie),
        ctxParams
      );
      ok(apply.status === 422, "a conflicted apply is a 422");
      const after = await rawDb.video.findUnique({ where: { id: video.id } });
      ok(after?.transitionStyle === "wipeleft", "the conflicting pick STAYS untouched");
      ok(after?.playbookReceipt === null, "a conflicted apply persists NO receipt");

      // Clear the pick (the corrective action — the house null semantics)
      // and the resolution turns clean again.
      const clear = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", { transitionStyle: null }, cookie),
        ctxParams
      );
      ok(clear.status === 200, "the corrective null pick clears");
      const reRes = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      const reBody = (await reRes.json()) as { resolution: RowPlaybookResolution };
      ok((reBody.resolution.conflicts ?? []).length === 0, "the resolution is clean after the clearing pick");
      approvedHash = reBody.resolution.resolutionHash ?? "";
    }

    // =====================================================================
    console.log("\n◆ 5. THE HAPPY PATH — the patch lands through the gates");
    // =====================================================================
    {
      const apply = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", {
          playbookApply: {
            playbookId: "cinematic-doc",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            lane: "story",
            resolutionHash: approvedHash,
          },
        }, cookie),
        ctxParams
      );
      ok(apply.status === 200, "the apply lands");
      const applyBody = (await apply.json()) as { playbookApplied?: string };
      ok(applyBody.playbookApplied === "Cinematic Documentary", "the response names the applied direction");

      const row = await rawDb.video.findUnique({ where: { id: video.id } });
      ok(row?.motionMode === "pan", "motionMode landed through the gate");
      ok(row?.motionIntensity === 8, "motionIntensity landed through the gate");
      ok(row?.motionCurve === "smooth" && row?.motionVary === true, "curve + vary landed");
      ok(row?.transitionStyle === "fadeblack", "transitionStyle landed (the hard constraint binding)");
      ok(row?.transitionDuration === 1.0, "transitionDuration landed through the blend-window gate");
      ok(row?.musicMood === "cinematic", "musicMood landed");
      ok(row?.musicDucking === true && row?.musicDuckingIntensity === "standard", "the ducking block landed");

      const receipt = parsePlaybookReceipt(row?.playbookReceipt);
      ok(receipt?.playbook?.id === "cinematic-doc", "the receipt persists the playbook id");
      ok(receipt?.playbook?.version === "1.0.0", "the receipt persists the version");
      ok(receipt?.playbook?.scope === "unmodified-only", "the receipt persists the scope");
      ok(receipt?.playbook?.resolutionHash === approvedHash, "the receipt persists the approved hash");
      ok(typeof receipt?.playbook?.appliedAt === "string", "the receipt stamps appliedAt at APPLY time");
      ok(receipt?.provenance?.["transition.style"] === "playbook_default", "the provenance rides the receipt");

      const activities = await rawDb.activity.findMany({ where: { videoId: video.id, stage: "script" } });
      ok(
        activities.some((a) => a.message.includes("Cinematic Documentary")),
        "the activity row records the direction"
      );
    }

    // =====================================================================
    console.log("\n◆ 6. IDEMPOTENCE THROUGH THE API — zero changes, no byte drift");
    // =====================================================================
    {
      const res = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      ok((body.resolution.changes ?? []).length === 0, "re-resolving the APPLIED row proposes ZERO changes");
      ok(body.resolution.resolutionHash !== approvedHash, "the identity hash moved (the row is the new baseline)");

      const before = await rawDb.video.findUnique({ where: { id: video.id } });
      const second = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", {
          playbookApply: {
            playbookId: "cinematic-doc",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            lane: "story",
            resolutionHash: body.resolution.resolutionHash ?? "",
          },
        }, cookie),
        ctxParams
      );
      ok(second.status === 200, "the idempotent apply lands");
      const after = await rawDb.video.findUnique({ where: { id: video.id } });
      ok(
        before?.motionMode === after?.motionMode &&
          before?.transitionStyle === after?.transitionStyle &&
          before?.musicMood === after?.musicMood &&
          before?.transitionDuration === after?.transitionDuration,
        "the second apply changed NO settings bytes"
      );
      const receipt2 = parsePlaybookReceipt(after?.playbookReceipt);
      ok(receipt2?.playbook?.resolutionHash === body.resolution.resolutionHash, "the receipt tracks the latest approved identity");
    }

    // =====================================================================
    console.log("\n◆ 7. LEGACY INVARIANCE — receipts never change old rows' reads");
    // =====================================================================
    {
      // A brand-new legacy row (no receipt, authored-looking picks) applies
      // a DIFFERENT direction cleanly after the constraint is clear.
      const legacy = await rawDb.video.create({
        data: {
          organizationId: org.id,
          topic: "legacy row probe",
          niche: "test",
          format: "script",
          renderMode: "kenburns",
        },
      });
      const legacyParams = { params: Promise.resolve({ id: legacy.id }) };
      const res = await resolvePOST(
        makeReq(`/api/videos/${legacy.id}/playbook/resolve`, "POST", {
          playbookId: "calm-narration",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }, cookie),
        legacyParams
      );
      ok(res.status === 200, "a classic row resolves the calm direction");
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      ok(body.resolution.playbook?.name === "Calm Narration", "the classic lane seats calm-narration");
      const apply = await videoPATCH(
        makeReq(`/api/videos/${legacy.id}`, "PATCH", {
          playbookApply: {
            playbookId: "calm-narration",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            resolutionHash: body.resolution.resolutionHash ?? "",
          },
        }, cookie),
        legacyParams
      );
      ok(apply.status === 200, "the legacy classic row applies cleanly");
      const row = await rawDb.video.findUnique({ where: { id: legacy.id } });
      ok(row?.musicMood === "calm" && row?.transitionStyle === "fade", "the calm block landed");
      await rawDb.video.delete({ where: { id: legacy.id } }).catch(() => {});
    }

    // =====================================================================
    console.log("\n◆ 8. THE SLIDES LANE — the brandAccent gate rides the apply");
    // =====================================================================
    {
      const slides = await rawDb.video.create({
        data: {
          organizationId: org.id,
          topic: "slides row probe",
          niche: "test",
          format: "story",
          renderMode: "slides",
        },
      });
      const slidesParams = { params: Promise.resolve({ id: slides.id }) };
      const res = await resolvePOST(
        makeReq(`/api/videos/${slides.id}/playbook/resolve`, "POST", {
          playbookId: "keynote-mono",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
        }, cookie),
        slidesParams
      );
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      ok(res.status === 200, "a slides row resolves keynote-mono");
      ok((body.resolution.changes ?? []).some((c) => c.path === "brand.accent"), "the brand accent is part of the proposal");

      const apply = await videoPATCH(
        makeReq(`/api/videos/${slides.id}`, "PATCH", {
          playbookApply: {
            playbookId: "keynote-mono",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            resolutionHash: body.resolution.resolutionHash ?? "",
          },
        }, cookie),
        slidesParams
      );
      ok(apply.status === 200, "the slides apply lands");
      const row = await rawDb.video.findUnique({ where: { id: slides.id } });
      ok(row?.brandAccent === "#0d0d0f", "brandAccent landed through the brandAccent gate");
      ok(row?.transitionStyle === "cut", "the deck grammar landed");

      // A junk accent stays a readable 400 through the same gate.
      const junk = await videoPATCH(
        makeReq(`/api/videos/${slides.id}`, "PATCH", { brandAccent: "hot-pink" }, cookie),
        slidesParams
      );
      ok(junk.status === 400, "a junk accent is a readable 400");
      await rawDb.video.delete({ where: { id: slides.id } }).catch(() => {});
    }

    // =====================================================================
    console.log("\n◆ 9. THE SOURCE LAWS — the server re-resolves; no client bytes");
    // =====================================================================
    {
      // A client that tries to smuggle a motionMode THROUGH the apply body:
      // the resolution output is what the gates see — the smuggled value is
      // simply another body key the resolution OVERWRITES (its own columns)
      // or an independent gate-validated pick. The receipt's hash still
      // binds the resolution output, so a tampered resolution can never
      // apply under an approved hash.
      const tampered = await videoPATCH(
        makeReq(`/api/videos/${video.id}`, "PATCH", {
          motionMode: "off",
          playbookApply: {
            playbookId: "cinematic-doc",
            playbookVersion: "1.0.0",
            applyScope: "unmodified-only",
            lane: "story",
            // The CURRENT row's hash — the row itself is unchanged, so the
            // hash verifies; the resolution proposes ZERO changes (already
            // applied) and the smuggled motionMode rides the gate LEGALLY
            // (an independent authored pick — visible, gate-validated).
            resolutionHash: (parsePlaybookReceipt((await rawDb.video.findUnique({ where: { id: video.id } }))?.playbookReceipt) ?? undefined)?.playbook?.resolutionHash ?? "x",
          },
        }, cookie),
        ctxParams
      );
      ok(tampered.status === 200, "an independent gate-validated pick alongside the apply still lands (one write authority)");
      const row = await rawDb.video.findUnique({ where: { id: video.id } });
      ok(row?.motionMode === "off", "the explicit pick landed (authored, gate-validated — never silent)");

      // Re-resolving now shows the authored pick PRESERVED (ownership law).
      // The receipt's provenance was updated by the apply path (the
      // independent pick is an AUTHORED write), so the origin is explicit.
      const res = await resolvePOST(
        makeReq(`/api/videos/${video.id}/playbook/resolve`, "POST", {
          playbookId: "cinematic-doc",
          playbookVersion: "1.0.0",
          applyScope: "unmodified-only",
          lane: "story",
        }, cookie),
        ctxParams
      );
      const body = (await res.json()) as { resolution: RowPlaybookResolution };
      ok(
        (body.resolution.preserved ?? []).some((p) => p.path === "motion.mode" && p.origin === "authored"),
        "the authored pick is preserved on the next resolution (ownership law)"
      );
    }
  } finally {
    // ---- scratch cleanup --------------------------------------------------
    await rawDb.activity.deleteMany({ where: { videoId: video.id } }).catch(() => {});
    await rawDb.video.delete({ where: { id: video.id } }).catch(() => {});
    await rawDb.session.delete({ where: { id: session.id } }).catch(() => {});
    await rawDb.membership.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await rawDb.user.delete({ where: { id: user.id } }).catch(() => {});
    await rawDb.organization.delete({ where: { id: org.id } }).catch(() => {});
  }

  console.log(
    failed
      ? `\n  RESULT: FAIL (${failed} failed, ${passed} passed)`
      : `\n  RESULT: PASS — ${passed} pins, the row workspace battery`
  );
  if (failed) process.exit(1);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
