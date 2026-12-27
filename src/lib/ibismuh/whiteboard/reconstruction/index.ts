// Unlimited-SVG reconstruction lane — THE CANDIDATE INDEX (master prompt
// §9 Studio integration). The one document that makes a video's candidates
// DISCOVERABLE: storage is a flat key/value object store (no list
// operation), so the lane keeps a per-video index at
//   {videoId}/whiteboard/reconstruction/index.json
// whose entries carry the candidate id + enqueue facts.
//
// LAWS
//   • The index is a DIRECTORY, never the authority: the RECEIPT
//     (receipt.json) is the single source of truth for a candidate's
//     standing (normalized/approved/rejected + every pipeline fact). A
//     stale index degrades to "unreadable entry" — nothing renders from
//     the index alone.
//   • Writes serialize per video within a process. The request records the
//     queued entry BEFORE publishing a job to the queue, so the worker
//     cannot race its own enqueue's initial write. This is not a
//     distributed lock; separate writers still rely on the queue lane.
//   • The document is deterministic JSON (stable key order) and every
//     parse is fail-soft: a corrupt index reads as EMPTY, never crashes a
//     route (metadata is never load-bearing — the asset-store's own law).
import { get, put } from "@/lib/ibismuh/storage";

export interface ReconstructionCandidateIndexEntry {
  candidateId: string;
  /** Job lifecycle (the RECEIPT carries the candidate lifecycle). */
  status: "queued" | "running" | "completed" | "failed";
  createdAt: string;
  requestedBy?: string;
  sourceMime: string;
  /** The readable failure reason when status === "failed". */
  error?: string;
}

export interface ReconstructionCandidateIndex {
  schema: "wb-reconstruction-index-1";
  entries: ReconstructionCandidateIndexEntry[];
}

export function reconstructionIndexPath(videoId: string): string {
  return `${videoId}/whiteboard/reconstruction/index.json`;
}

export function emptyCandidateIndex(): ReconstructionCandidateIndex {
  return { schema: "wb-reconstruction-index-1", entries: [] };
}

/** Only a genuinely missing object may initialize a new index. A failed
 * read or invalid document must never become an empty overwrite. */
async function readIndexForMutation(videoId: string): Promise<ReconstructionCandidateIndex> {
  let buf: Buffer;
  try {
    buf = await get(reconstructionIndexPath(videoId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT" ||
        (error instanceof Error && error.message === `storage: missing object "${reconstructionIndexPath(videoId)}"`)) {
      return emptyCandidateIndex();
    }
    throw error;
  }
  const parsed = JSON.parse(buf.toString("utf8")) as ReconstructionCandidateIndex;
  if (parsed?.schema !== "wb-reconstruction-index-1" || !Array.isArray(parsed.entries)) {
    throw new Error("invalid reconstruction candidate index");
  }
  return {
    schema: "wb-reconstruction-index-1",
    entries: parsed.entries.filter(
      (e) => e && typeof e.candidateId === "string" && typeof e.status === "string"
    ),
  };
}

/** Read-only list route remains fail-soft; mutation is intentionally strict. */
export async function readCandidateIndex(videoId: string): Promise<ReconstructionCandidateIndex> {
  try {
    return await readIndexForMutation(videoId);
  } catch {
    return emptyCandidateIndex();
  }
}

const mutations = new Map<string, Promise<void>>();

/** Serialize the entire read-modify-write; a failed writer cannot poison
 * the next one. No lock is retained once the last waiter finishes. */
export async function mutateCandidateIndex(
  videoId: string,
  mutate: (entries: ReconstructionCandidateIndexEntry[]) => ReconstructionCandidateIndexEntry[]
): Promise<ReconstructionCandidateIndex> {
  const previous = mutations.get(videoId) ?? Promise.resolve();
  const pending = previous.then(async () => {
    const current = await readIndexForMutation(videoId);
    const next: ReconstructionCandidateIndex = {
      schema: "wb-reconstruction-index-1",
      entries: mutate([...current.entries]),
    };
    await put(reconstructionIndexPath(videoId), Buffer.from(JSON.stringify(next, null, 2), "utf8"));
    return next;
  });
  const settled = pending.then(() => undefined, () => undefined);
  mutations.set(videoId, settled);
  try {
    return await pending;
  } finally {
    if (mutations.get(videoId) === settled) mutations.delete(videoId);
  }
}

export async function removeCandidateIndexEntry(videoId: string, candidateId: string): Promise<void> {
  await mutateCandidateIndex(videoId, (entries) => entries.filter((e) => e.candidateId !== candidateId));
}

/** Append (or refresh by candidateId) one entry — newest LAST (the list
 *  route sorts for display). */
export async function upsertCandidateIndexEntry(
  videoId: string,
  entry: ReconstructionCandidateIndexEntry
): Promise<void> {
  await mutateCandidateIndex(videoId, (entries) => {
    const rest = entries.filter((e) => e.candidateId !== entry.candidateId);
    return [...rest, entry];
  });
}

/** Patch one entry's job-lifecycle facts by candidateId (no-op when absent). */
export async function patchCandidateIndexEntry(
  videoId: string,
  candidateId: string,
  patch: Partial<Pick<ReconstructionCandidateIndexEntry, "status" | "error">>
): Promise<void> {
  await mutateCandidateIndex(videoId, (entries) =>
    entries.map((e) => (e.candidateId === candidateId ? { ...e, ...patch } : e))
  );
}
