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
//   • Writes are read-modify-whole-write with last-write-wins semantics
//     (documented; acceptable because a video's reconstruction jobs are
//     serialized on the per-video queue lane and approval decisions are
//     single-shot — the receipts carry the audit anyway).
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

/** Read the index fail-soft: absent or corrupt ⇒ empty (never a crash). */
export async function readCandidateIndex(videoId: string): Promise<ReconstructionCandidateIndex> {
  try {
    const buf = await get(reconstructionIndexPath(videoId));
    const parsed = JSON.parse(buf.toString("utf8")) as ReconstructionCandidateIndex;
    if (parsed?.schema !== "wb-reconstruction-index-1" || !Array.isArray(parsed.entries)) {
      return emptyCandidateIndex();
    }
    // Tolerant entry filter: malformed entries drop (never break the list).
    const entries = parsed.entries.filter(
      (e) => e && typeof e.candidateId === "string" && typeof e.status === "string"
    );
    return { schema: "wb-reconstruction-index-1", entries };
  } catch {
    return emptyCandidateIndex();
  }
}

/** Read-modify-whole-write. `mutate` receives the freshly-read entries and
 *  returns the next entries (pure); the serialized form is deterministic
 *  (fixed key order by construction). */
export async function mutateCandidateIndex(
  videoId: string,
  mutate: (entries: ReconstructionCandidateIndexEntry[]) => ReconstructionCandidateIndexEntry[]
): Promise<ReconstructionCandidateIndex> {
  const current = await readCandidateIndex(videoId);
  const entries = mutate([...current.entries]);
  const next: ReconstructionCandidateIndex = { schema: "wb-reconstruction-index-1", entries };
  await put(reconstructionIndexPath(videoId), Buffer.from(JSON.stringify(next, null, 2), "utf8"));
  return next;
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
