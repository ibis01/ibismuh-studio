// Unlimited-SVG reconstruction lane — MANIFEST → WhiteboardAsset COMPILE
// (master prompt §8.5 / §6). The ONE place reconstruction metadata lands in
// the existing execution contract: drawOrder, penGroups, role, textMode,
// tags. Nothing else — the manifest NEVER becomes a competing grammar, and
// the compiled asset is admitted through the SAME wall as every upload
// (the pipeline runs that wall BEFORE compiling; compile is metadata-only).
import type { WhiteboardAsset, AssetRole } from "../assets";
import type { ReconstructedElementManifest } from "./contract";
import { classifyCandidate } from "./classify";
import { walkSvgElements } from "./normalize";
import type { CompoundReviewEntry, DroppedEntry } from "./normalize";
import { sequenceForAsset, WB_RECON_SEQUENCING_VERSION } from "./sequencing";

/** Element statuses that MAY enter a compiled asset (engine-representable):
 *  genuine strokes, fill reveals, policy-supported handwriting, and honest
 *  fallbacks. unsupported / rejected / compound-review NEVER compile — they
 *  stay in the candidate for the author's decision. */
const COMPILED_STATUSES = new Set(["progressive-stroke", "fill-reveal", "handwritten-text", "fallback-only"]);

export interface CompileResult {
  drawOrder: string[];
  penGroups: Record<string, string[]>;
  role: AssetRole;
  textMode?: "glyph" | "hand" | "marker";
}

/** Compile the manifest into the existing WhiteboardAsset fields. PURE.
 *  Pen groups: progressive strokes bucket by (stroke-width, linecap) — the
 *  validator's pen-consistency law judges each bucket; fills and texts are
 *  not pen content. Deterministic: buckets ordered by first appearance. */
export function compileManifest(assetSvgPaths: { id: string; strokeWidth?: number; linecap?: string }[], manifest: ReconstructedElementManifest[]): CompileResult {
  const byId = new Map(manifest.map((m) => [m.id, m]));
  // drawOrder: compiled elements in the manifest's candidate order.
  const compiled = manifest
    .filter((m) => COMPILED_STATUSES.has(m.status))
    .sort((a, b) => a.drawOrderCandidate - b.drawOrderCandidate);
  const drawOrder = compiled.map((m) => m.id);

  // Pen groups: strokes only, bucketed by effective pen identity.
  const buckets = new Map<string, string[]>();
  for (const p of assetSvgPaths) {
    const m = byId.get(p.id);
    if (!m || m.status !== "progressive-stroke") continue;
    const sw = p.strokeWidth ?? 4;
    const cap = p.linecap ?? "round";
    const key = `pen-sw${sw}-${cap}`;
    const list = buckets.get(key) ?? [];
    list.push(p.id);
    buckets.set(key, list);
  }
  const penGroups: Record<string, string[]> = {};
  let n = 1;
  for (const [key, ids] of buckets) {
    if (ids.length === 0) continue;
    penGroups[`pen-${n}`] = ids;
    n++;
    void key;
  }

  // Dominant role: most common compiled role (ties → outline).
  const roleCount = new Map<AssetRole, number>();
  for (const m of compiled) roleCount.set(m.role as AssetRole, (roleCount.get(m.role as AssetRole) ?? 0) + 1);
  let role: AssetRole = "outline";
  let best = 0;
  for (const [r, count] of roleCount) {
    if (count > best || (count === best && r === "outline")) {
      best = count;
      role = r;
    }
  }

  // Text mode: glyph (handwriting outlines) when the candidate carries
  // policy-supported text — the engine's single-face law takes over.
  const hasText = compiled.some((m) => m.status === "handwritten-text");
  return { drawOrder, penGroups, role, ...(hasText ? { textMode: "glyph" as const } : {}) };
}

/** Stamp the compiled metadata + the provenance tag onto an ALREADY-ADMITTED
 *  asset (post-wall — metadata cannot weaken admission). */
export function applyCompiledMetadata(asset: WhiteboardAsset, compiled: CompileResult): WhiteboardAsset {
  return {
    ...asset,
    tags: Array.from(new Set([...asset.tags, "reconstructed"])),
    ...(compiled.drawOrder.length > 0 ? { drawOrder: compiled.drawOrder } : {}),
    ...(Object.keys(compiled.penGroups).length > 0 ? { penGroups: compiled.penGroups } : {}),
    role: compiled.role,
    ...(compiled.textMode ? { textMode: compiled.textMode } : {}),
  };
}

/** The ONE classification+compile seam the pipeline and the approval route
 *  share: classify the admitted fragment deterministically, SEQUENCE the
 *  compiled elements (§8 — grouping + nearest-endpoint travel order, riding
 *  the manifest's own drawOrderCandidate/groupId fields), compile the
 *  manifest into the existing contract fields, stamp the asset. Same input
 *  bytes ⇒ byte-identical asset (the approval route re-runs it as defense
 *  in depth). */
export function classificationForAsset(
  asset: WhiteboardAsset,
  candidateId: string,
  compoundReview: CompoundReviewEntry[] = [],
  dropped: DroppedEntry[] = [],
  /** WB-RECON M7 — the author's revision: hidden ids join the exclusion
   *  surgery (they leave the compiled fragment exactly like the
   *  classifier's unsupported/rejected verdicts — deletion-only post-wall
   *  surgery, the retired elements stay in the candidate for audit). */
  authorHidden: ReadonlySet<string> = new Set()
): { asset: WhiteboardAsset; manifest: ReconstructedElementManifest[]; byStatus: Record<string, number>; compiledOrder: string[]; sequenceVersion: string } {
  const classified = classifyCandidate({ asset, compoundReview, dropped });
  // THE EXCLUSION SURGERY: unsupported/rejected elements NEVER compile — and
  // they must also LEAVE the compiled fragment, otherwise the engine would
  // schedule them as genuine strokes (an honesty hole, not a rendering
  // nicety). Removal is deletion-only post-wall surgery: it can never
  // introduce content, only retire it (the retired elements stay in the
  // candidate document for the author's review). The author's hidden set
  // rides the SAME surgery (the revision is the author's own exclusion).
  const excluded = new Set([
    ...classified.manifest.filter((m) => m.status === "unsupported" || m.status === "rejected").map((m) => m.id),
    ...authorHidden,
  ]);
  let svg = asset.svg;
  if (excluded.size > 0) {
    const removals: { start: number; end: number }[] = [];
    for (const el of walkSvgElements(asset.svg)) {
      if (el.attrs.id !== undefined && excluded.has(el.attrs.id) && el.end !== -1) {
        removals.push({ start: el.start, end: el.end });
      }
    }
    removals.sort((a, b) => b.start - a.start);
    for (const r of removals) svg = svg.slice(0, r.start) + svg.slice(r.end);
  }
  const pathTags = svg.match(/<path\b[^>]*>/g) ?? [];
  const paths = pathTags
    .map((tag) => ({
      id: /\sid="([^"]+)"/.exec(tag)?.[1] ?? "",
      strokeWidth: Number(/\sstroke-width="([-\d.]+)"/.exec(tag)?.[1] ?? NaN) || undefined,
      linecap: /\sstroke-linecap="([^"]*)"/.exec(tag)?.[1],
    }))
    .filter((p) => p.id !== "" && !authorHidden.has(p.id));

  // §8 — THE SEQUENCE: group the progressive strokes into logical visual
  // parts, order the chain by nearest-endpoint pen travel (deterministic
  // tie-breaks), preserve direction, slot fills after their containers and
  // labels last. The sequence lands ONLY in the manifest's own fields
  // (drawOrderCandidate/groupId/dependencies/evidence/reversed) —
  // compileManifest then reads the same drawOrderCandidate it always did.
  // A sequencing failure degrades to the §8.4 document-order proposal (the
  // classification's own candidate order) — never a crash.
  let sequenceVersion = WB_RECON_SEQUENCING_VERSION;
  try {
    const sequenced = sequenceForAsset({ asset: { ...asset, svg }, manifest: classified.manifest });
    const byId = new Map(sequenced.sequence.map((s) => [s.id, s]));
    for (const m of classified.manifest) {
      const hit = byId.get(m.id);
      if (!hit) continue; // retired entries keep their document-order candidate
      m.drawOrderCandidate = hit.order;
      m.groupId = hit.groupId;
      m.reversed = hit.reversed || undefined;
      m.evidence = [...m.evidence, ...hit.evidence];
    }
    sequenceVersion = sequenced.version;
  } catch {
    /* the §8.4 proposal stands (classify's own order) — honest degradation */
  }

  const compiled = compileManifest(paths, classified.manifest);
  const stamped = applyCompiledMetadata({ ...asset, svg }, compiled);
  void candidateId;
  return {
    asset: stamped,
    manifest: classified.manifest,
    byStatus: classified.byStatus as Record<string, number>,
    compiledOrder: classified.compiledOrder,
    sequenceVersion,
  };
}
