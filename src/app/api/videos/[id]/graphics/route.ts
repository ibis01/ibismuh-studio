import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { videoDir } from "@/lib/ibismuh/ai";
import { sceneWavFile } from "@/lib/ibismuh/story";
import { wavDurationSec } from "@/lib/ibismuh/wav";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import type { WhiteboardDocMeta } from "@/lib/ibismuh/playbooks/provenance";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";
import { resolveGraphicsPlaybook } from "@/lib/ibismuh/playbooks/resolver-graphics2d";
import {
  GRAPHICS_BUDGETS,
  GRAPHICS_FRAME_BUDGET,
  GRAPHICS_SURFACES,
  parseGraphicsProject,
  serializeGraphicsProject,
  validateGraphicsDoc,
} from "@/lib/ibismuh/graphics/types";
import { graphicsBudgetReport } from "@/lib/ibismuh/graphics/preflight";
import { graphicsQcMatrix } from "@/lib/ibismuh/graphics/qc";
import { GRAPHICS_DRAFT_SCALES } from "@/lib/ibismuh/graphics/draft";

type Ctx = { params: Promise<{ id: string }> };

/**
 * S123 (G1) P4 — the Motion Graphics Engine's document routes (the
 * whiteboard route family, mirrored onto the graphics contract).
 *
 * GET  — the doc (validated server-side before return), the MEASURED
 *        narration durations (`voMs`, WAV header math on the standing
 *        scene-NN.wav files — S152: this IS clock truth now, the render
 *        extends an unplanned scene to its narration + tail, and the
 *        studio surfaces the extended windows through the same numbers),
 *        the budgets for client-side
 *        enforcement, the draft scales, and the preflight + QC evidence
 *        (the R-1 budget report + the G1 subcheck matrix — the same rows
 *        the render admission will judge).
 * PUT  — save the whole doc. Validation is the ENGINE validator
 *        (parseGraphicsDoc's tolerant read → the doc or its verbatim
 *        errors); the stored bytes are the strict, byte-stable envelope
 *        write ({rev, doc} — serializeGraphicsProject). Concurrency is the
 *        WHITEBOARD PRECEDENT (design §2.1): the editor echoes the advisory
 *        rev it read; a stale rev returns 409 WITH the server's current doc
 *        so the editor can offer a diff. LWW stays the final law — rev is
 *        UX, not a guarantee. Back-compat: a PUT with no rev writes
 *        unconditionally (old clients keep working). A save invalidates
 *        the stale renders exactly the way slide edits do.
 */

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  // The envelope read — the whiteboard's {rev, project} shape mirrored (a
  // bare pre-envelope doc still loads: rev 0, the additive-read posture).
  const env = parseGraphicsProject(video.graphicsDoc);
  const doc = env?.doc ?? null;

  // S123 — measured narration per scene (WAV header math; the render's
  // voFilesFor picks up the same files). Only `scene-<n>` ids map to the
  // WAV layout — hand-authored scene ids ride the narration estimate,
  // exactly like the render (one mapping law).
  const voMs: Record<string, number> = {};
  if (doc) {
    const dir = videoDir(id);
    for (const scene of doc.scenes) {
      const m = /^scene-(\d+)$/.exec(scene.id);
      if (!m) continue;
      const index = Number(m[1]);
      if (!Number.isInteger(index) || index < 1 || index > 999) continue;
      const wav = path.join(dir, sceneWavFile(index));
      if (!fs.existsSync(wav)) continue;
      try {
        const sec = wavDurationSec(fs.readFileSync(wav));
        if (sec > 0) voMs[scene.id] = Math.round(sec * 1000);
      } catch {
        /* unreadable/odd header → the scene rides the estimate */
      }
    }
  }

  // The preflight + QC evidence — the SAME reports the admission gate and
  // the render will judge (the studio shows what the click will do).
  // S152 — the measured narration map feeds both, so the evidence and the
  // studio's clock are the EXTENDED clock the render will deliver.
  let preflight: ReturnType<typeof graphicsBudgetReport> | null = null;
  let qc: ReturnType<typeof graphicsQcMatrix> | null = null;
  if (doc) {
    const voMsMap = new Map(Object.entries(voMs));
    try {
      preflight = graphicsBudgetReport(doc, voMsMap);
    } catch {
      preflight = null; // a doc with no scenes — the validator refuses it anyway
    }
    qc = graphicsQcMatrix(doc, Object.keys(voMs).length, voMsMap);
  }

  return NextResponse.json({
    doc,
    rev: env?.rev ?? 0,
    // WB-PLAYBOOKS Phase Five (5b) — the doc's playbook/provenance block
    // (the studio's direction surface + provenance badges read this;
    // absent on legacy docs).
    ...(env?.meta ? { meta: env.meta } : {}),
    voMs,
    preflight,
    qc,
    budgets: {
      ...GRAPHICS_BUDGETS,
      renderFrames: GRAPHICS_FRAME_BUDGET,
      surfaces: GRAPHICS_SURFACES,
      draftScales: GRAPHICS_DRAFT_SCALES,
    },
  });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video)
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const rawApply = body?.playbookApply;
  const rawDoc = body?.doc;
  if (!rawApply && (rawDoc === undefined || rawDoc === null))
    return NextResponse.json({ error: "A graphics doc is required" }, { status: 400 });

  // --- WB-PLAYBOOKS Phase Five (5b): the revision-bound playbook apply
  // path (the whiteboard route's transaction law, mirrored onto the
  // graphics contract). The client NEVER submits doc bytes for a playbook
  // apply — it submits the reviewed RESOLUTION REQUEST + the hash it
  // approved. The server re-resolves against the CURRENT doc and persists
  // the exact reviewed resolution (the directive's §11 transaction law):
  //   1. rev verified (409 with current on drift) — the reviewed
  //      resolution was computed against this same rev.
  //   2. hash verified — the approved resolution IS the applied one
  //      (any drift between review and apply is a 409, never an apply).
  //   3. conflicts block (422) — an actionable result, never a silent
  //      overwrite of a conflicting recipe stamp.
  //   4. the result persists through the EXISTING validator + rev bump +
  //      invalidation machinery (one write authority, unchanged).
  if (rawApply && typeof rawApply === "object") {
    const apply = rawApply as Record<string, unknown>;
    const playbookId = apply.playbookId;
    const playbookVersion = apply.playbookVersion;
    const applyScope = apply.applyScope;
    const approvedHash = apply.resolutionHash;
    if (
      typeof playbookId !== "string" ||
      typeof playbookVersion !== "string" ||
      typeof approvedHash !== "string" ||
      (applyScope !== "unmodified-only" &&
        applyScope !== "selected-scenes" &&
        applyScope !== "all-scenes")
    ) {
      return NextResponse.json(
        { error: "playbookApply requires playbookId, playbookVersion, applyScope and resolutionHash strings" },
        { status: 400 }
      );
    }
    const sceneIds =
      Array.isArray(apply.sceneIds) && apply.sceneIds.every((s) => typeof s === "string")
        ? (apply.sceneIds as string[])
        : undefined;
    const overrides =
      apply.overrides !== undefined &&
      typeof apply.overrides === "object" &&
      apply.overrides !== null
        ? (apply.overrides as PlaybookOverrides)
        : undefined;

    // Advisory concurrency FIRST (the reviewed resolution bound this rev).
    const current = parseGraphicsProject(video.graphicsDoc);
    if (!current?.doc)
      return NextResponse.json({ error: "This video has no graphics doc" }, { status: 400 });
    const bodyRev = body?.rev;
    if (
      typeof bodyRev === "number" &&
      Number.isInteger(bodyRev) &&
      bodyRev !== current.rev
    ) {
      return NextResponse.json(
        {
          error: `This graphics doc changed under you — server rev ${current.rev}, you approved against ${bodyRev}. The playbook review must be recomputed.`,
          current: { rev: current.rev, doc: current.doc },
        },
        { status: 409 }
      );
    }

    // The apply transaction re-resolves (same computation as review).
    const resolution = resolveGraphicsPlaybook({
      doc: current.doc,
      playbookId,
      playbookVersion,
      lane: "graphics2d",
      applyScope: applyScope as PlaybookApplyScope,
      ...(sceneIds ? { sceneIds } : {}),
      ...(overrides ? { overrides } : {}),
      ...(current.meta?.provenance ? { provenance: current.meta.provenance } : {}),
    });
    if (!resolution.ok || !resolution.proposed) {
      return NextResponse.json(
        {
          error: `The playbook apply could not complete — ${resolution.message ?? resolution.code}`,
          resolution,
        },
        { status: 422 }
      );
    }
    // THE HASH LAW: the approved resolution IS the applied one.
    if (resolution.resolutionHash !== approvedHash) {
      return NextResponse.json(
        {
          error:
            "The approved resolution does not match a fresh resolution of the current doc — the review is stale. Recompute the direction review and approve again.",
          current: { rev: current.rev, doc: current.doc },
          freshHash: resolution.resolutionHash,
        },
        { status: 409 }
      );
    }
    // Conflicts block the apply (actionable, never silent).
    if ((resolution.conflicts ?? []).length > 0) {
      return NextResponse.json(
        {
          error: "The resolution carries unresolved conflicts — resolve them and approve again.",
          resolution,
        },
        { status: 422 }
      );
    }

    const rev = current.rev + 1;
    const meta: WhiteboardDocMeta = {
      ...(resolution.meta ?? {}),
      playbook: resolution.meta?.playbook
        ? { ...resolution.meta.playbook, appliedAt: new Date().toISOString() }
        : undefined,
    };
    await db.video.update({
      where: { id },
      data: {
        graphicsDoc: serializeGraphicsProject({
          rev,
          doc: resolution.proposed,
          ...(meta.playbook ? { meta: meta as WhiteboardDocMeta } : {}),
        }),
      },
    });
    await invalidateRenderedArtifacts(id);
    await db.video.update({
      where: { id },
      data: { hasVideo: false, videoDuration: null },
    });
    return NextResponse.json({ rev, doc: resolution.proposed, meta });
  }

  if (rawDoc === undefined || rawDoc === null)
    return NextResponse.json({ error: "A graphics doc is required" }, { status: 400 });

  // The engine validator — the tolerant read; its error strings go back
  // verbatim (design §4: no second error vocabulary). Warnings ride the
  // response so the studio can surface what was dropped/clamped.
  const result = validateGraphicsDoc(rawDoc);
  if (result.doc === null)
    return NextResponse.json({ errors: result.errors }, { status: 400 });

  // Advisory concurrency (the whiteboard route's shape and wording, mirrored
  // exactly): the editor echoes the rev it read; a mismatch returns 409 WITH
  // the server's current doc so the editor can offer a diff. LWW stays the
  // final law — rev is UX, not a guarantee (design §2.1). Back-compat: a PUT
  // with no rev (old clients, pre-envelope builds) writes unconditionally.
  const current = parseGraphicsProject(video.graphicsDoc);
  const bodyRev = body?.rev;
  if (
    current &&
    typeof bodyRev === "number" &&
    Number.isInteger(bodyRev) &&
    bodyRev !== current.rev
  ) {
    return NextResponse.json(
      {
        error: `This graphics doc changed under you — server rev ${current.rev}, you saved against ${bodyRev}`,
        current: { rev: current.rev, doc: current.doc },
      },
      { status: 409 }
    );
  }

  const rev = (current?.rev ?? 0) + 1;
  await db.video.update({
    where: { id },
    data: { graphicsDoc: serializeGraphicsProject({ rev, doc: result.doc }) },
  });

  // A doc edit stales the rendered artifacts (design §2.3) — same
  // invalidation discipline as every other visual mutation (the sweep
  // covers graphics/scene-N.mp4 + the labelled drafts since P3).
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({
    rev,
    doc: result.doc,
    warnings: result.warnings,
  });
}
