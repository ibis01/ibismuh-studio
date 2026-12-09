import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { get, put } from "@/lib/ibismuh/storage";
import { loadLibrary } from "@/lib/ibismuh/whiteboard/assets";
import { validateUploadedSvg, type TracedUploadMeta } from "@/lib/ibismuh/whiteboard/upload";
import { saveVideoUpload, listVideoUploads } from "@/lib/ibismuh/whiteboard/asset-store";
import { classificationForAsset } from "@/lib/ibismuh/whiteboard/reconstruction/compile";
import { reconstructionPaths } from "@/lib/ibismuh/whiteboard/reconstruction/contract";
import { patchCandidateIndexEntry } from "@/lib/ibismuh/whiteboard/reconstruction/index";
import { approveReceiptJson, rejectReceiptJson } from "@/lib/ibismuh/whiteboard/reconstruction/job";
import { drawMapFromPaths, commandCountsFor } from "@/lib/ibismuh/whiteboard/path-authoring/draw-map";
import { writeDrawMap } from "@/lib/ibismuh/whiteboard/path-authoring/draw-map-store";
import { readRevision, writeRevision, deleteRevision, validateRevisionAgainstManifest, type ReconstructionRevision } from "@/lib/ibismuh/whiteboard/reconstruction/revision";
import { decideFallback } from "@/lib/ibismuh/whiteboard/reconstruction/fallback";
import { parseQualityReport } from "@/lib/ibismuh/whiteboard/reconstruction/quality";
import { withDecisionLock } from "@/lib/ibismuh/whiteboard/reconstruction/decision-lock";

type Ctx = { params: Promise<{ id: string; candidateId: string }> };

/**
 * Unlimited-SVG reconstruction lane — the AUTHOR REVIEW SURFACE (master
 * prompt §9). GET returns every representation an author needs to judge the
 * candidate: the receipt (provenance, census, warnings), the manifest
 * (per-element honest statuses + the draw-order PROPOSAL), and the
 * normalized candidate document. `?part=source` streams the REFERENCE
 * image bytes instead (the review panel's side-by-side view; the sniff
 * names the content type — no extension guessing). POST records the
 * explicit decision:
 *
 *   approve — the wall runs AGAIN on the candidate bytes (defense in depth;
 *             the candidate that enters the library is the candidate that
 *             passed), the manifest compiles into the existing
 *             WhiteboardAsset contract, and the asset lands through the
 *             EXISTING upload seam (saveVideoUpload, uploadedBy
 *             "reconstruction"). The draw-map editor, behaviour inspector
 *             and every existing authoring surface then operate on it
 *             natively — no second editing vocabulary.
 *   reject  — the receipt records the decision; the raw output + candidate
 *             stay stored for audit (§6.2).
 *
 * A generated candidate NEVER becomes a production asset because the
 * generation job completed (master prompt §9.2) — approval is this call,
 * by this user, recorded on the receipt.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();

  const { id, candidateId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

  const paths = reconstructionPaths(id, candidateId);

  // ?part=source — the reference image itself (the review panel renders it
  // beside the candidate; the bytes pass no wall here because they were
  // wall-checked at enqueue time and stored verbatim for audit §6.2).
  const part = req.nextUrl.searchParams.get("part");
  if (part === "source") {
    let source: Buffer;
    let receipt: { input?: { sourceMime?: string } };
    try {
      source = await get(paths.source);
      receipt = JSON.parse((await get(paths.receipt)).toString("utf8")) as { input?: { sourceMime?: string } };
    } catch {
      return NextResponse.json({ error: "no reconstruction candidate with that id on this video" }, { status: 404 });
    }
    // The MIME comes from the RECEIPT's sniffed sourceMime — never from a
    // filename extension (there is none on a stored key). WebP sources ride
    // their own type since the §6.1 admission: streaming WebP bytes under
    // image/png made the review panel's <img> decode a lie.
    const sourceMime = receipt.input?.sourceMime;
    const mime =
      sourceMime === "image/jpeg"
        ? "image/jpeg"
        : sourceMime === "image/webp"
          ? "image/webp"
          : "image/png";
    return new NextResponse(new Uint8Array(source), {
      status: 200,
      headers: { "content-type": mime, "cache-control": "private, max-age=60" },
    });
  }

  let receiptJson: string;
  try {
    receiptJson = (await get(paths.receipt)).toString("utf8");
  } catch {
    return NextResponse.json({ error: "no reconstruction candidate with that id on this video" }, { status: 404 });
  }
  const manifest = await get(paths.manifest)
    .then((b) => JSON.parse(b.toString("utf8")) as unknown)
    .catch(() => null);
  const candidateSvg = await get(paths.candidate)
    .then((b) => b.toString("utf8"))
    .catch(() => null);
  const revision = await readRevision(id, candidateId);

  // previewSvg — THE ONLY fragment the review UI may render. The stored
  // candidate document is the PRE-sanitization bytes kept for audit (§6.2);
  // the wall re-runs HERE so the panel previews exactly what approval would
  // admit (the preview ≡ approved ONE-DERIVATION law), and the author's
  // revision applies to the preview too (hidden elements leave it — the
  // preview shows what approval would compile NOW). Fail-soft: a wall
  // refusal (id collision with a newer upload, budget drift) yields null
  // and the panel explains — it never falls back to the raw document.
  let previewSvg: string | null = null;
  let previewViewBox: { w: number; h: number } | null = null;
  let previewErrors: string[] | null = null;
  if (candidateSvg !== null) {
    const reserved = new Set(loadLibrary().assets.keys());
    for (const row of await listVideoUploads(id)) reserved.add(row.assetId);
    const wall = validateUploadedSvg(Buffer.from(candidateSvg, "utf8"), `${candidateId}.svg`, reserved);
    if (wall.ok) {
      previewSvg = wall.asset.svg;
      previewViewBox = { w: wall.asset.viewBox.w, h: wall.asset.viewBox.h };
      const hiddenSet = new Set(revision?.hidden ?? []);
      if (hiddenSet.size > 0) {
        // Deletion-only post-wall surgery (the compile exclusion's own law):
        // the hidden elements leave the preview; the raw bytes stay intact.
        const { walkSvgElements } = await import("@/lib/ibismuh/whiteboard/reconstruction/normalize");
        const removals: { start: number; end: number }[] = [];
        for (const el of walkSvgElements(wall.asset.svg)) {
          if (el.attrs.id !== undefined && hiddenSet.has(el.attrs.id) && el.end !== -1) {
            removals.push({ start: el.start, end: el.end });
          }
        }
        removals.sort((a, b) => b.start - a.start);
        for (const r of removals) previewSvg = previewSvg.slice(0, r.start) + previewSvg.slice(r.end);
      }
    } else previewErrors = wall.errors;
  }

  return NextResponse.json({
    candidateId,
    receipt: JSON.parse(receiptJson) as unknown,
    // The approved ASSET id (server-returned truth — the pipeline's compiled
    // asset id, the same derivation the approval route lands): the review
    // panel's standalone "Place in scene" uses THIS, never a UI-side
    // re-derivation (one id authority).
    approvedAssetId:
      (JSON.parse(receiptJson) as { compiledAsset?: { id?: string } | null }).compiledAsset?.id ?? null,
    manifest,
    candidateSvg,
    revision,
    previewSvg,
    previewViewBox,
    previewErrors,
    // §13 — the FALLBACK PLAN: what approving would actually present (A–F
    // per element + the candidate's honest ceiling), derived from the
    // manifest + the §7 quality report. Never a silent degradation.
    fallback: decideFallback({
      manifest: Array.isArray(manifest) ? (manifest as import("@/lib/ibismuh/whiteboard/reconstruction/contract").ReconstructedElementManifest[]) : [],
      quality: parseQualityReport((JSON.parse(receiptJson) as { quality?: unknown }).quality),
      admitted: (JSON.parse(receiptJson) as { admission?: { ok?: boolean } }).admission?.ok === true,
    }),
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id, candidateId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });
  const revision = await readRevision(id, candidateId);

  const body = (await req.json().catch(() => null)) as { action?: string; note?: string } | null;
  const action = body?.action;
  if (action !== "approve" && action !== "reject")
    return NextResponse.json({ error: "action must be \"approve\" or \"reject\"" }, { status: 400 });

  const paths = reconstructionPaths(id, candidateId);
  // THE DECISION LOCK — approve/reject is single-shot under concurrency:
  // simultaneous decisions queue here and the loser re-reads the receipt
  // AFTER the winner's write, losing with the readable 409 (no duplicate
  // upload row, no duplicate draw map, no duplicate activity).
  return withDecisionLock(`recon-decision:${id}:${candidateId}`, async () => {
  let receiptJson: string;
  try {
    receiptJson = (await get(paths.receipt)).toString("utf8");
  } catch {
    return NextResponse.json({ error: "no reconstruction candidate with that id on this video" }, { status: 404 });
  }
  const at = new Date().toISOString();
  const standing = JSON.parse(receiptJson) as {
    status?: string;
    input?: { sourceHash?: string; sourceBytes?: number };
    provider?: { id?: string; model?: string; modelRevision?: string; temperature?: number; latencyMs?: number };
    rawOutput?: { hash?: string };
    normalization?: { normalizedOutputHash?: string; version?: string };
    manifest?: { byStatus?: Record<string, number> };
  };

  if (action === "reject") {
    // The SAME single-shot law approve obeys — a decision is terminal, and
    // reject-after-approve must never overwrite the approval's provenance.
    if (standing.status === "approved")
      return NextResponse.json({ error: "this candidate is already approved — the asset's draw map is the editing surface now" }, { status: 409 });
    if (standing.status === "rejected")
      return NextResponse.json({ error: "this candidate was already rejected" }, { status: 409 });
    const updated = rejectReceiptJson(receiptJson, auth.ctx.userId, at, body?.note);
    if (!updated) return NextResponse.json({ error: "the stored receipt is unreadable" }, { status: 500 });
    await put(paths.receipt, Buffer.from(updated, "utf8"));
    await patchCandidateIndexEntry(id, candidateId, { status: "completed" });
    await db.activity.create({
      data: {
        organizationId: video.organizationId,
        userId: auth.ctx.userId,
        videoId: id,
        stage: "whiteboard",
        message: `Reconstruction candidate "${candidateId}" rejected by an author`,
      },
    });
    return NextResponse.json({ candidateId, status: "rejected" });
  }

  // approve — the receipt must carry a NORMALIZED candidate (never approve
  // a rejected candidate; never approve twice).
  if (standing.status === "approved")
    return NextResponse.json({ error: "this candidate is already approved" }, { status: 409 });
  if (standing.status === "rejected")
    return NextResponse.json({ error: "this candidate was rejected — regenerate instead" }, { status: 409 });

  let candidateSvg: string;
  try {
    candidateSvg = (await get(paths.candidate)).toString("utf8");
  } catch {
    return NextResponse.json(
      { error: "the normalized candidate document is missing — regenerate the candidate" },
      { status: 409 }
    );
  }

  // THE WALL, again, at approval time: id collisions against the CURRENT
  // library (built-ins + uploads), budgets, the W3 geometry law — the same
  // gates, the same order, no approval-side leniency.
  const reserved = new Set(loadLibrary().assets.keys());
  for (const row of await listVideoUploads(id)) reserved.add(row.assetId);
  const wall = validateUploadedSvg(Buffer.from(candidateSvg, "utf8"), `${candidateId}.svg`, reserved);
  if (!wall.ok)
    return NextResponse.json(
      { error: "the candidate failed the admission wall at approval time", errors: wall.errors },
      { status: 422 }
    );

  // Manifest compile — the SAME deterministic classification the pipeline
  // ran (same fragment bytes ⇒ same manifest), stamped into the existing
  // WhiteboardAsset contract fields only — now WITH the author's revision:
  // hidden elements join the exclusion surgery, direction flips ride the
  // initial draw map (the EDITED revision is what approval compiles, §11).
  const classification = classificationForAsset(wall.asset, candidateId, [], [], new Set(revision?.hidden ?? []));
  const asset = classification.asset;
  const meta: TracedUploadMeta = {
    strokes: wall.paths,
    commands: wall.commands,
    sourceBytes: standing.input?.sourceBytes ?? 0,
    sourceFormat: "png",
    ms: standing.provider?.latencyMs ?? 0,
    quality: "reconstruction",
    reconstruction: {
      candidateId,
      provider: standing.provider?.id ?? "unknown",
      model: standing.provider?.model ?? "unknown",
      modelRevision: standing.provider?.modelRevision,
      temperature: standing.provider?.temperature,
      sourceHash: standing.input?.sourceHash ?? "",
      rawOutputHash: standing.rawOutput?.hash ?? "",
      normalizedOutputHash: standing.normalization?.normalizedOutputHash ?? "",
      normalizerVersion: standing.normalization?.version ?? "unknown",
      approvedBy: auth.ctx.userId,
      approvedAt: at,
      statusCounts: standing.manifest?.byStatus ?? {},
      // WB-RECON M3 — the compiled engine contract rides the row: the
      // upload store persists fragment bytes only, so the load seam
      // re-attaches drawOrder/penGroups/role/textMode from here (the
      // engine view keeps the compiled law even without a draw map).
      compiled: {
        drawOrder: asset.drawOrder ?? [],
        penGroups: asset.penGroups ?? {},
        role: asset.role ?? "outline",
        ...(asset.textMode ? { textMode: asset.textMode } : {}),
      },
      // WB-RECON M5 — the sequence provenance rides the row too.
      sequenceVersion: classification.sequenceVersion,
      // WB-RECON M7 — the author's revision rides the provenance chain.
      ...(revision ? { revision: { hidden: revision.hidden, reversed: revision.reversed } } : {}),
    },
  };
  const row = await saveVideoUpload(video, asset, "reconstruction", meta);

  // WB-RECON M3 — the compiled draw order lands AS THE ASSET'S INITIAL
  // DRAW MAP (the draw-map is the ONE draw-order authority for uploads,
  // and its editor is the ONE editing vocabulary): the load derivation
  // then reorders the fragment deterministically (preview ≡ engine), and
  // the author can reorder/reverse/split/hide the reconstructed strokes
  // from day one through the existing editor. The map covers EVERY
  // fragment path id (compiled ones carry the compiled position; the
  // rest keep document order after them) — the cover law holds.
  const fragmentPaths = (asset.svg.match(/<path\b[^>]*>/g) ?? [])
    .map((tag) => ({ id: /\sid="([^"]+)"/.exec(tag)?.[1] ?? "" }))
    .filter((p) => p.id !== "");
  const compiledOrder = asset.drawOrder ?? [];
  const compiledIndex = new Map(compiledOrder.map((id, i) => [id, i]));
  const reversedByPath = new Map([
    ...classification.manifest.filter((m) => m.reversed).flatMap((m) => m.pathIds.map((pid) => [pid, true] as const)),
    // WB-RECON M7 — the author's direction flips ride the same map (the
    // sequence's direction remains the default; the author's edit wins).
    ...(revision?.reversed ?? []).map((pid) => [pid, true] as const),
  ]);
  const mapped = drawMapFromPaths(asset.id, fragmentPaths);
  let nextOrder = compiledOrder.length;
  const strokes = mapped.strokes.map((s) => {
    const hit = compiledIndex.get(s.id);
    const rev = reversedByPath.get(s.id);
    return {
      ...(hit !== undefined ? { ...s, order: hit } : { ...s, order: nextOrder++ }),
      ...(rev ? { reversed: true } : {}),
    };
  });
  await writeDrawMap(
    video.id,
    asset.id,
    { ...mapped, strokes },
    asset.svg,
    commandCountsFor(asset.svg)
  ).catch(() => undefined);

  const updated = approveReceiptJson(receiptJson, auth.ctx.userId, at, revision ? { hidden: revision.hidden, reversed: revision.reversed } : null);
  if (updated) await put(paths.receipt, Buffer.from(updated, "utf8"));
  await patchCandidateIndexEntry(id, candidateId, { status: "completed" });

  await db.activity.create({
    data: {
      organizationId: video.organizationId,
      userId: auth.ctx.userId,
      videoId: id,
      stage: "whiteboard",
      message: `Reconstruction candidate "${candidateId}" approved — asset "${asset.id}" (${wall.paths} paths, ${wall.commands} commands${revision ? `, author revision: ${revision.hidden.length} hidden / ${revision.reversed.length} flipped` : ""}) entered the library through the standard admission wall`,
    },
  });
  return NextResponse.json(
    { candidateId, status: "approved", assetId: asset.id, paths: wall.paths, commands: wall.commands, bytes: row.bytes },
    { status: 201 }
  );
  });
}

/**
 * WB-RECON M7 — the AUTHOR REVISION (§11, the editable reconstruction
 * workflow). PATCH persists the author's element-level edits as a separate
 * revision object (the pristine candidate bytes stay untouched — the
 * draw-map store's source law); approval compiles the EDITED revision and
 * the provenance chain records the edit.
 *
 *   PATCH { hidden?: string[], reversed?: string[] }  → 200 { revision }
 *   PATCH {} / DELETE                                 → 200 (revision cleared)
 *   ghost ids / double-booked ids                     → 422 { errors }
 *   approved/rejected candidates                      → 409 (a decision is
 *   recorded — regenerate instead)
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id, candidateId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  if (video.format !== "story")
    return NextResponse.json({ error: "Not a scene-based video" }, { status: 400 });

  const paths = reconstructionPaths(id, candidateId);
  let receiptJson: string;
  try {
    receiptJson = (await get(paths.receipt)).toString("utf8");
  } catch {
    return NextResponse.json({ error: "no reconstruction candidate with that id on this video" }, { status: 404 });
  }
  const standing = JSON.parse(receiptJson) as { status?: string };
  if (standing.status === "approved")
    return NextResponse.json({ error: "this candidate is already approved — the asset's draw map is the editing surface now" }, { status: 409 });
  if (standing.status === "rejected")
    return NextResponse.json({ error: "this candidate was rejected — regenerate instead" }, { status: 409 });

  const manifestIds = await get(paths.manifest)
    .then((b) => {
      const list = JSON.parse(b.toString("utf8")) as Array<{ id: string }>;
      return new Set(list.map((m) => m.id));
    })
    .catch(() => new Set<string>());
  if (manifestIds.size === 0)
    return NextResponse.json({ error: "the candidate's manifest is missing — regenerate the candidate" }, { status: 409 });

  const body = (await req.json().catch(() => null)) as { hidden?: unknown; reversed?: unknown } | null;
  const wantsClear = body === null || (body.hidden === undefined && body.reversed === undefined) || (Array.isArray(body.hidden) && body.hidden.length === 0 && Array.isArray(body.reversed) && body.reversed.length === 0);
  if (wantsClear) {
    await deleteRevision(id, candidateId);
    return NextResponse.json({ candidateId, revision: null });
  }
  const verdict = validateRevisionAgainstManifest({ schema: undefined, hidden: body?.hidden as string[] | undefined, reversed: body?.reversed as string[] | undefined }, manifestIds);
  if (!verdict.ok)
    return NextResponse.json({ error: "the revision fails the manifest law", errors: verdict.errors }, { status: 422 });
  const stored: ReconstructionRevision = {
    ...verdict.revision,
    editedBy: auth.ctx.userId,
    editedAt: new Date().toISOString(),
  };
  await writeRevision(id, candidateId, stored);
  await db.activity.create({
    data: {
      organizationId: video.organizationId,
      userId: auth.ctx.userId,
      videoId: id,
      stage: "whiteboard",
      message: `Reconstruction candidate "${candidateId}" revised — ${stored.hidden.length} element(s) hidden, ${stored.reversed.length} direction flip(s)`,
    },
  });
  return NextResponse.json({ candidateId, revision: stored });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = await requireUser(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter();
  const { id, candidateId } = await ctx.params;
  const video = await db.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
  await deleteRevision(id, candidateId);
  return NextResponse.json({ candidateId, revision: null });
}
