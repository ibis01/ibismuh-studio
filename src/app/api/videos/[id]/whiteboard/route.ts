import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { videoDir } from "@/lib/ibismuh/ai";
import { sceneWavFile } from "@/lib/ibismuh/story";
import { wavDurationSec } from "@/lib/ibismuh/wav";
import { validateWhiteboardProject, WB_BUDGETS } from "@/lib/ibismuh/whiteboard/storyboard";
import { WB_PATH_COMMAND_BUDGET } from "@/lib/ibismuh/whiteboard/assets";
import { WB_RENDER_FRAME_BUDGET } from "@/lib/ibismuh/whiteboard/timing";
import {
  parseWhiteboardDoc,
  serializeWhiteboardDoc,
  type WhiteboardDoc,
} from "@/lib/ibismuh/whiteboard/whiteboard-planner";
import { invalidateRenderedArtifacts } from "@/lib/ibismuh/render";
import { loadVideoLibrary } from "@/lib/ibismuh/whiteboard/asset-store";
import {
  builtinCatalogManifest,
  whiteboardCatalogRows,
} from "@/lib/ibismuh/catalog/manifest";
import type { CatalogAssetMeta } from "@/lib/ibismuh/catalog/contracts";
import { resolvePlaybook } from "@/lib/ibismuh/playbooks/resolver";
import type { PlaybookApplyScope, PlaybookOverrides } from "@/lib/ibismuh/playbooks/contract";

type Ctx = { params: Promise<{ id: string }> };

/**
 * S67 — the Whiteboard Engine's document routes (E9 Phase A, E1 design §4).
 *
 * GET  — the doc (validated server-side before return), the editor palette
 *        (asset ids, viewBoxes, tags, drawable summaries — NOT raw SVG for
 *        the built-ins, which ride the client bundle) and the resource
 *        budgets for client-side enforcement. S68: the MEASURED narration
 *        durations (`voMs`, WAV header math on the standing scene-NN.wav
 *        files — the same files the render's voFilesFor picks up) so the
 *        editor's playback timing agrees with the render instead of riding
 *        the narration estimate whenever a real VO exists. S69 (Phase C):
 *        the palette merges this video's UPLOADED assets — uploads carry
 *        their sanitized `svg` over the wire (they cannot ride the bundle)
 *        plus provenance; the doc validates against the SAME merged
 *        library (one merge law, editor and renderer).
 * PUT  — save the whole doc. Validation is the engine validator against
 *        the merged library; its error strings are returned verbatim (no
 *        second error vocabulary). 409 on a rev mismatch with the current
 *        doc in the response. A save invalidates the stale renders exactly
 *        the way slide edits do.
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

  const doc = parseWhiteboardDoc(video.whiteboardProject);
  let project = doc?.project ?? null;
  // S69 — the ONE merged library: built-ins + this video's uploads.
  const { lib, uploads, uploadedAssets } = await loadVideoLibrary(id);
  if (project) {
    // Server-side validation before return: a doc the live library can no
    // longer satisfy (an asset renamed, a path gone) reads as "no project"
    // rather than poisoning the editor with an unrenderable one.
    const validated = validateWhiteboardProject(project, lib.libraryIndex);
    project = validated.project;
  }

  // The editor palette: ids + geometry + drawables. Built-ins never ship
  // raw markup (the client bundle carries the library); UPLOADED assets
  // ride the wire — sanitized fragment + viewBox + provenance — because
  // the bundle cannot know them (E9 Phase C).
  const library = [...lib.assets.values()].map((a) => {
    const ex = lib.extracted.get(a.id);
    const upload = uploadedAssets.get(a.id);
    const row = uploads.find((r) => r.assetId === a.id);
    return {
      id: a.id,
      w: a.viewBox.w,
      h: a.viewBox.h,
      tags: a.tags,
      paths: ex ? ex.paths.map((p) => p.id) : [],
      texts: ex ? ex.texts.map((t) => t.id) : [],
      ...(upload
        ? {
            uploaded: true as const,
            svg: upload.svg,
            bytes: row?.bytes ?? 0,
            uploadedBy: row?.uploadedBy ?? "",
            // P0 — the trace provenance the palette labels read
            // ("traced · N strokes"); absent on pre-P0/SVG rows.
            ...(row?.traced
              ? { traced: { strokes: row.traced.strokes, quality: row.traced.quality, sourceFormat: row.traced.sourceFormat } }
              : {}),
          }
        : {}),
    };
  });

  // S68 — measured narration per scene (WAV header math; the render's
  // ffprobe reports the same duration for the PCM WAVs the TTS lane writes).
  // Only `scene-<n>` ids map to the WAV layout — hand-authored scene ids
  // ride the narration estimate, exactly like the render (one mapping law).
  const voMs: Record<string, number> = {};
  if (project) {
    const dir = videoDir(id);
    for (const scene of project.scenes) {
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

  // Phase B slice 4 — the catalog browser's rows: the deterministic search
  // engine (catalog/search.ts) runs CLIENT-SIDE over these rows. Built-ins
  // + compounds ride the memoized builtin manifest (the CI laws' own rows);
  // uploads derive rows on the spot (the same mechanical derivation — the
  // search matches on their tags). One list, one vocabulary.
  // WB-M6 — the palette's duplicate-key law: the builtin manifest ALREADY
  // carries the compound rows (catalog/manifest.ts's own assets assembly),
  // so spreading compoundCatalogRows here shipped every compound id TWICE —
  // five duplicated ids rode the GET's catalogRows and the palette's
  // id-keyed rows raised React duplicate-key warnings on every open. The
  // manifest is the ONE writer of the compound rows (the one-source law);
  // uploads are the only additive lane here (user ids cannot collide with
  // the registry by construction).
  const catalogRows: CatalogAssetMeta[] = [
    ...builtinCatalogManifest().assets.filter((r) => r.lane === "whiteboard"),
    ...whiteboardCatalogRows([...uploadedAssets.values()]),
  ];

  return NextResponse.json({
    project,
    rev: doc?.rev ?? 0,
    // WB-PLAYBOOKS Phase Two — the doc's playbook/provenance block (the
    // editor's Direction panel + provenance badges read this; absent on
    // legacy docs).
    ...(doc?.meta ? { meta: doc.meta } : {}),
    library,
    catalogRows,
    voMs,
    budgets: {
      ...WB_BUDGETS,
      pathCommandsPerPath: WB_PATH_COMMAND_BUDGET,
      renderFrames: WB_RENDER_FRAME_BUDGET,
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

  const body = await req.json().catch(() => null);
  const rawProject = (body as Record<string, unknown> | null)?.project;
  const rawApply = (body as Record<string, unknown> | null)?.playbookApply;
  if (!rawProject && !rawApply)
    return NextResponse.json({ error: "A whiteboard project is required" }, { status: 400 });

  // --- WB-PLAYBOOKS Phase Two: the revision-bound playbook apply path ---
  // The client NEVER submits project bytes for a playbook apply — it
  // submits the reviewed RESOLUTION REQUEST + the hash it approved. The
  // server re-resolves against the CURRENT doc and persists the exact
  // reviewed resolution (the directive's §11 transaction law):
  //   1. rev verified (409 with current on drift) — the reviewed
  //      resolution was computed against this same rev.
  //   2. hash verified — the approved resolution IS the applied one
  //      (any drift between review and apply is a 409, never an apply).
  //   3. the result persists through the EXISTING validator + rev bump +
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
    const current = parseWhiteboardDoc(video.whiteboardProject);
    if (!current?.project)
      return NextResponse.json({ error: "This video has no whiteboard project" }, { status: 400 });
    const bodyRev = (body as Record<string, unknown> | null)?.rev;
    if (
      typeof bodyRev === "number" &&
      Number.isInteger(bodyRev) &&
      bodyRev !== current.rev
    ) {
      return NextResponse.json(
        {
          error: `This whiteboard changed under you — server rev ${current.rev}, you approved against ${bodyRev}. The playbook review must be recomputed.`,
          current: { rev: current.rev, project: current.project },
        },
        { status: 409 }
      );
    }

    // The apply transaction re-resolves (same computation as review).
    const resolution = resolvePlaybook({
      project: current.project,
      playbookId,
      playbookVersion,
      lane: "whiteboard",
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
            "The approved resolution does not match a fresh resolution of the current project — the review is stale. Recompute the direction review and approve again.",
          current: { rev: current.rev, project: current.project },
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
    const meta: WhiteboardDoc["meta"] = {
      ...(resolution.meta ?? {}),
      playbook: resolution.meta?.playbook
        ? { ...resolution.meta.playbook, appliedAt: new Date().toISOString() }
        : undefined,
    };
    await db.video.update({
      where: { id },
      data: {
        whiteboardProject: serializeWhiteboardDoc({
          rev,
          project: resolution.proposed,
          ...(meta.playbook ? { meta: meta as WhiteboardDoc["meta"] } : {}),
        }),
      },
    });
    await invalidateRenderedArtifacts(id);
    await db.video.update({
      where: { id },
      data: { hasVideo: false, videoDuration: null },
    });
    return NextResponse.json({ rev, project: resolution.proposed, meta });
  }

  if (!rawProject)
    return NextResponse.json({ error: "A whiteboard project is required" }, { status: 400 });

  // The engine validator — against the merged library (built-ins + this
  // video's uploads); its error strings go back verbatim (design §4).
  const { lib } = await loadVideoLibrary(id);
  const { project, errors } = validateWhiteboardProject(rawProject, lib.libraryIndex);
  if (!project)
    return NextResponse.json({ errors }, { status: 400 });

  // Advisory concurrency: the editor echoes the rev it read; a mismatch
  // returns 409 WITH the server's current doc so the editor can offer a
  // diff. LWW stays the final law — rev is UX, not a guarantee (design §2.1).
  const current = parseWhiteboardDoc(video.whiteboardProject);
  const bodyRev = (body as Record<string, unknown> | null)?.rev;
  if (
    current &&
    typeof bodyRev === "number" &&
    Number.isInteger(bodyRev) &&
    bodyRev !== current.rev
  ) {
    return NextResponse.json(
      {
        error: `This whiteboard changed under you — server rev ${current.rev}, you saved against ${bodyRev}`,
        current: { rev: current.rev, project: current.project },
      },
      { status: 409 }
    );
  }

  const rev = (current?.rev ?? 0) + 1;
  await db.video.update({
    where: { id },
    data: { whiteboardProject: serializeWhiteboardDoc({ rev, project }) },
  });

  // A project edit stales the rendered artifacts (design §2.3) — same
  // invalidation discipline as every other visual mutation.
  await invalidateRenderedArtifacts(id);
  await db.video.update({
    where: { id },
    data: { hasVideo: false, videoDuration: null },
  });

  return NextResponse.json({ rev, project });
}
