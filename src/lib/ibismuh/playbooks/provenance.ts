// WB-PLAYBOOKS Phase One — the field-level provenance representation that
// rides the whiteboard doc envelope.
//
// WHERE IT LIVES: the `WhiteboardDoc {rev, project}` envelope gains an
// OPTIONAL `meta` key (see whiteboard-planner.ts). The doc envelope — NOT
// the project body — is the right home: the engine validator builds a
// fresh project object from known fields and would (correctly) drop
// unknown keys; provenance is persistence-layer bookkeeping about the
// project, not engine-owned scene data. A doc without meta parses and
// serializes byte-identically to its pre-playbook shape (the additive law).
//
// THE LAWS:
//   ADDITIVE — absent meta = legacy project; every existing value is then
//   treated as "unknown_legacy" and PRESERVED (never inferred to be an
//   unused default merely because it matches an old profile).
//   HONEST — the provenance map records the ORIGIN of a value, not its
//   content; identical values with different origins are different rows.
//   FAIL-CLOSED — a malformed meta (junk origins, junk playbook block)
//   is dropped at parse time (the doc stays readable); a malformed PLAYBOOK
//   BLOCK is dropped too — provenance bookkeeping must never make a
//   readable project unreadable.

import type { ProvenanceOrigin } from "./contract";

/** The playbook identity block persisted with an applied resolution. */
export interface WhiteboardPlaybookMeta {
  id: string;
  version: string;
  /** Stamped by the APPLY step (server clock) — never by the pure
   *  resolver, and never part of the resolution hash. */
  appliedAt?: string;
  /** The scope the applied resolution used. */
  scope: "unmodified-only" | "selected-scenes" | "all-scenes";
  /** Scene ids for the selected-scenes scope. */
  sceneIds?: string[];
  /** The resolution hash the creator approved (re-verified at apply). */
  resolutionHash: string;
  /** The adapter version that produced the resolution. */
  adapterVersion: string;
}

/** Field-level provenance: dotted path → origin. Paths the map omits are
 *  (per the legacy law) treated as unknown_legacy when a playbook later
 *  needs to decide ownership. */
export type WhiteboardProvenanceMap = Record<string, ProvenanceOrigin>;

/** The doc-envelope meta block (whiteboard-planner.ts WhiteboardDoc.meta). */
export interface WhiteboardDocMeta {
  playbook?: WhiteboardPlaybookMeta;
  provenance?: WhiteboardProvenanceMap;
}

const PROVENANCE_ORIGINS: readonly ProvenanceOrigin[] = [
  "authored",
  "playbook_default",
  "system_default",
  "system_clamped",
  "unknown_legacy",
];

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Tolerant meta validation: returns a well-formed meta or null (never
 *  throws — bookkeeping must never corrupt a read). */
export function parseWhiteboardDocMeta(raw: unknown): WhiteboardDocMeta | null {
  if (!isPlainRecord(raw)) return null;
  const out: WhiteboardDocMeta = {};

  // The playbook block — every field is checked; a junk block is dropped.
  if (raw.playbook !== undefined) {
    const pb = raw.playbook;
    if (
      isPlainRecord(pb) &&
      typeof pb.id === "string" &&
      pb.id.length > 0 &&
      typeof pb.version === "string" &&
      pb.version.length > 0 &&
      typeof pb.resolutionHash === "string" &&
      pb.resolutionHash.length > 0 &&
      typeof pb.adapterVersion === "string" &&
      pb.adapterVersion.length > 0 &&
      (pb.scope === "unmodified-only" || pb.scope === "selected-scenes" || pb.scope === "all-scenes") &&
      (pb.appliedAt === undefined || typeof pb.appliedAt === "string") &&
      (pb.sceneIds === undefined ||
        (Array.isArray(pb.sceneIds) && pb.sceneIds.every((s) => typeof s === "string")))
    ) {
      out.playbook = {
        id: pb.id,
        version: pb.version,
        scope: pb.scope,
        resolutionHash: pb.resolutionHash,
        adapterVersion: pb.adapterVersion,
        ...(pb.appliedAt !== undefined ? { appliedAt: pb.appliedAt } : {}),
        ...(pb.sceneIds !== undefined ? { sceneIds: pb.sceneIds as string[] } : {}),
      };
    }
  }

  // The provenance map — junk entries are dropped individually (a partly
  // readable map is more honest than no map; unknown rows simply fall
  // back to the legacy law).
  if (raw.provenance !== undefined && isPlainRecord(raw.provenance)) {
    const entries = Object.entries(raw.provenance).filter(
      ([path, origin]) =>
        typeof path === "string" &&
        path.length > 0 &&
        typeof origin === "string" &&
        (PROVENANCE_ORIGINS as readonly string[]).includes(origin)
    );
    if (entries.length > 0) {
      out.provenance = Object.fromEntries(entries) as WhiteboardProvenanceMap;
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}
