// Unlimited-SVG reconstruction lane — THE CANDIDATE REVISION (master
// prompt §11: the editable reconstruction workflow).
//
// THE SOURCE LAW (the draw-map store's own law, mirrored): the author's
// edits are CREATIVE DATA kept as a separate revision object next to the
// candidate — the pristine normalized candidate bytes are NEVER baked
// over. Approval compiles the EDITED revision; the provenance chain
// (candidate receipt + revision record) stays complete.
//
//   {videoId}/whiteboard/reconstruction/{candidateId}/candidate.svg  (pristine)
//   {videoId}/whiteboard/reconstruction/{candidateId}/revision.json  (the edit)
//
// WHAT AN AUTHOR MAY EDIT (§11, the honest scope):
//   • hidden  — manifest element ids the author REMOVES from the compiled
//     revision (they leave the compiled fragment exactly like the
//     classifier's unsupported/rejected exclusions — deletion-only
//     post-wall surgery; they stay in the candidate document for audit).
//   • reversed — stroke ids whose draw DIRECTION the author flips (the
//     initial draw map carries them reversed; the sequence's own
//     direction remains the default).
//
// LAWS: fail-closed id validation (every id must exist in the stored
// manifest), deterministic JSON, and a parse that degrades to "no
// revision" — metadata is never load-bearing.
import { get, put, remove } from "@/lib/ibismuh/storage";
import { reconstructionPaths } from "./contract";

export const WB_RECON_REVISION_VERSION = "wb-recon-revision-1";

export interface ReconstructionRevision {
  schema: typeof WB_RECON_REVISION_VERSION;
  /** Manifest element ids excluded from the compiled revision. */
  hidden: string[];
  /** Progressive-stroke ids the author flips (draw from the end). */
  reversed: string[];
  /** Who edited, when (the provenance chain's tail). */
  editedBy?: string;
  editedAt?: string;
}

export function revisionPaths(videoId: string, candidateId: string): string {
  return `${reconstructionPaths(videoId, candidateId).receipt.replace(/receipt\.json$/, "")}revision.json`;
}

export function emptyRevision(): ReconstructionRevision {
  return { schema: WB_RECON_REVISION_VERSION, hidden: [], reversed: [] };
}

/** Validate a revision against the stored manifest's ids. Returns the
 *  normalized revision or the readable refusal — never a silent fix. */
export function validateRevisionAgainstManifest(
  raw: unknown,
  manifestIds: ReadonlySet<string>
): { ok: true; revision: ReconstructionRevision } | { ok: false; errors: string[] } {
  if (typeof raw !== "object" || raw === null) return { ok: false, errors: ["the revision must be an object"] };
  const r = raw as Partial<ReconstructionRevision>;
  if (r.schema !== undefined && r.schema !== WB_RECON_REVISION_VERSION) {
    return { ok: false, errors: [`unknown revision schema "${String(r.schema)}" (this parser speaks ${WB_RECON_REVISION_VERSION})`] };
  }
  const hidden = r.hidden ?? [];
  const reversed = r.reversed ?? [];
  if (!Array.isArray(hidden) || hidden.some((id) => typeof id !== "string")) {
    return { ok: false, errors: ["revision.hidden must be an array of element ids"] };
  }
  if (!Array.isArray(reversed) || reversed.some((id) => typeof id !== "string")) {
    return { ok: false, errors: ["revision.reversed must be an array of element ids"] };
  }
  const errors: string[] = [];
  for (const id of hidden) if (!manifestIds.has(id)) errors.push(`hidden id "${id}" is not in the candidate's manifest`);
  for (const id of reversed) if (!manifestIds.has(id)) errors.push(`reversed id "${id}" is not in the candidate's manifest`);
  if (errors.length > 0) return { ok: false, errors };
  if (hidden.length === 0 && reversed.length === 0) {
    return { ok: false, errors: ["the revision is empty — clear it with a DELETE instead (an empty revision would be a silent no-op)"] };
  }
  const dup = (arr: string[]): string | null => {
    const seen = new Set<string>();
    for (const id of arr) {
      if (seen.has(id)) return id;
      seen.add(id);
    }
    return null;
  };
  const dupHidden = dup(hidden);
  const dupReversed = dup(reversed);
  if (dupHidden) return { ok: false, errors: [`hidden id "${dupHidden}" appears twice`] };
  if (dupReversed) return { ok: false, errors: [`reversed id "${dupReversed}" appears twice`] };
  const overlap = hidden.find((id) => reversed.includes(id));
  if (overlap) return { ok: false, errors: [`"${overlap}" is both hidden and reversed — decide one fate`] };
  return {
    ok: true,
    revision: {
      schema: WB_RECON_REVISION_VERSION,
      hidden: [...hidden],
      reversed: [...reversed],
      ...(typeof r.editedBy === "string" ? { editedBy: r.editedBy } : {}),
      ...(typeof r.editedAt === "string" ? { editedAt: r.editedAt } : {}),
    },
  };
}

/** Read the stored revision (fail-soft: absent/corrupt ⇒ null — the
 *  pristine candidate compiles when no revision exists). */
export async function readRevision(videoId: string, candidateId: string): Promise<ReconstructionRevision | null> {
  try {
    const buf = await get(revisionPaths(videoId, candidateId));
    const parsed = JSON.parse(buf.toString("utf8")) as ReconstructionRevision;
    if (parsed?.schema !== WB_RECON_REVISION_VERSION || !Array.isArray(parsed.hidden) || !Array.isArray(parsed.reversed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeRevision(videoId: string, candidateId: string, revision: ReconstructionRevision): Promise<void> {
  await put(revisionPaths(videoId, candidateId), Buffer.from(JSON.stringify(revision, null, 2), "utf8"));
}

export async function deleteRevision(videoId: string, candidateId: string): Promise<void> {
  await remove(revisionPaths(videoId, candidateId)).catch(() => undefined);
}
